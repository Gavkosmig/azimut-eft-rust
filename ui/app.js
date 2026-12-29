'use strict';
let page = 'map',
  updates = { state: 'idle', current: '2.2.0', auto: true },
  tab = 'route',
  W = {},
  selected = '',
  historyShots = [],
  rest = false,
  hasFolder = false,
  miniOpen = false,
  replayTimer,
  notification,
  raidNumber = 0;
const openedDoors = new Set();
const esc = (s) => String(s ?? '').replace(/[<>"'&]/g, (c) => '&#' + c.charCodeAt(0) + ';');
const send = (cmd, params = {}) => window.chrome.webview.postMessage({ cmd, ...params });
const btn = (a, html, cl = '', title = '') =>
  '<button data-a="' + esc(a) + '" class="' + cl + '" title="' + esc(title) + '">' + html + '</button>';
const ib = (a, i, title, cl = '') => btn(a, icon(i), 'square ' + cl, title);
const cap = (s) => '<div class="kicker">' + esc(s) + '</div>';
const opt = (id, name, on) =>
  '<option value="' + esc(id) + '" ' + (on ? 'selected' : '') + '>' + esc(name) + '</option>';
const tick = (b) => '<i class="tick ' + (b ? 'on' : '') + '">' + (b ? icon('check', 15) : '') + '</i>';
const toggle = (array, x) => {
  let i = array.indexOf(x);
  if (i < 0) array.push(x);
  else array.splice(i, 1);
};
const tabs = (prefix, values, val) =>
  '<div class="tabs">' +
  Object.entries(values)
    .map(([id, t]) => btn(prefix + ':' + id, t, id === val ? 'active' : ''))
    .join('') +
  '</div>';
const art =
  '<svg class="art" width="216" height="180" viewBox="0 0 216 180" fill="none" stroke="#d1f87b">' +
  Array.from(
    { length: 22 },
    (_, i) =>
      '<path d="M5 ' +
      (20 + i * 7) +
      ' Q74 ' +
      (-40 + i * 6) +
      ' 96 ' +
      (30 + i * 5) +
      ' T208 ' +
      i * 9 +
      '"/>',
  ).join('') +
  '</svg>';
function toast(t) {
  let n = $('#toast');
  n.textContent = t;
  n.className = 'on';
  clearTimeout(notification);
  notification = setTimeout(() => (n.className = ''), 2200);
}
const pages = {
  map: ['map', 'Карта'],
  tasks: ['tasks', 'Задания'],
  room: ['room', 'Ключи'],
  loot: ['loot', 'Лут'],
  scan: ['camera', 'Сканер'],
  hide: ['hide', 'Сборки'],
  replay: ['replay', 'Архив'],
  gear: ['gear', 'Настройки'],
};
const titles = {
  lock: 'Двери',
  cache: 'Тайники',
  spawn: 'Спавны',
  exit: 'Выходы',
  goal: 'Задания',
  transit: 'Переходы',
  needed: 'Нужный лут',
  route: 'Маршрут',
  trail: 'Пройденный путь',
  heat: 'Тепловая карта ЧВК',
  mine: 'Мины',
  sniper: 'Снайперские зоны',
  boss: 'Зоны боссов',
};
const shotWarnings = {
  conflict: 'Кнопка занята в Азимуте. Выберите другую.',
  folder: 'Укажите папку снимков EFT.',
  missing:
    'Нет снимков с координатами после трёх нажатий. Проверьте кнопку и папку. Сделайте снимок вручную для продолжения.',
  blocked: 'Windows не приняла нажатие. Проверьте назначение кнопки и сделайте снимок вручную.',
  duplicate: 'Автоскрин уже работает в другой копии Азимута.',
};
function shotStatus() {
  if (!W.shots?.enabled) return 'Автоскрин выключен';
  return (
    shotWarnings[W.shotState] ||
    (W.shotState === 'running'
      ? 'Автоскрин работает'
      : W.shotState === 'waiting'
        ? 'Нажатие пропущено из-за зажатой клавиши'
        : 'Жду активного окна EFT')
  );
}
function header() {
  if (mini) {
    $('#bar').innerHTML =
      '<span class="brand">' +
      logo +
      '</span><b class="grow clip">' +
      esc(m?.name || 'Азимут') +
      '</b>' +
      (W.shots?.enabled
        ? '<span class="' +
          (shotWarnings[W.shotState] ? 'warn' : 'accent') +
          '" title="' +
          esc(shotStatus()) +
          '">' +
          icon('camera', 16) +
          '</span>'
        : '') +
      ib('show', 'expand', 'Открыть план') +
      ib('mini', 'close', 'Скрыть');
    return;
  }
  let t = fix(),
    out = t && !inMap(t.p),
    online = members.filter((x) => x.online).length;
  $('#bar').innerHTML =
    '<div class="brand">' +
    logo +
    'АЗИМУТ</div>' +
    (updates.state === 'ready'
      ? btn(
          'updates',
          icon('refresh', 15) + esc(updates.message),
          'active update-badge',
          'Обновление готово',
        )
      : '<span class="pill">RUST ' + esc(updates.current) + '</span>') +
    '<div class="sep"></div>' +
    btn(
      'shotSettings',
      '<i class="led ' +
        (t && !out ? 'ok' : '') +
        '"></i>' +
        (W.shots?.enabled && shotWarnings[W.shotState]
          ? 'Автоскрин · Пауза'
          : replaying
            ? 'Повтор рейда'
            : out
              ? 'Снимок вне карты'
              : t
                ? 'Снимок · ' + new Date(t.t).toLocaleTimeString('ru')
                : hasFolder
                  ? 'Ожидание снимка'
                  : 'Выберите папку снимков'),
      'status',
      shotStatus(),
    ) +
    '<div class="grow"></div>' +
    btn(
      'squad',
      icon('squad') + 'Отряд' + (members.length ? ' · ' + online + '/' + members.length : ''),
      'outlined',
    ) +
    btn(
      'mini',
      icon('mini') + (miniOpen ? 'Скрыть миникарту' : 'Миникарта'),
      miniOpen ? 'active' : 'primary',
    ) +
    ib('toggle', 'minus', 'Скрыть в трей') +
    ib('quit', 'power', 'Выйти из Азимута');
  $('#rail').innerHTML = Object.entries(pages)
    .map(
      ([id, [i, t]]) =>
        (id === 'gear' ? '<div class="grow"></div>' : '') +
        btn('page:' + id, icon(i, 21) + t, page === id ? 'active' : '', t),
    )
    .join('');
}
function popup(html = '', right = false) {
  let f = $('#float');
  if (f.querySelector('.doorMeta')) draw();
  f.className = right ? 'right' : '';
  f.innerHTML = html;
  f.scrollTop = 0;
}
function autoYawButton(wide = false) {
  const tip = S.autoYaw
    ? 'Камера следует за взглядом по снимкам EFT. Нажмите, чтобы зафиксировать угол.'
    : 'Поворачивать 3D-карту по направлению взгляда с каждого снимка EFT';
  return btn('autoYaw', tick(S.autoYaw) + 'Автоповорот', wide ? 'wide' : S.autoYaw ? 'active' : '', tip);
}
function hud() {
  if (!m) return;
  canvas.classList.toggle('pick', picking);
  let floor = floorImage ? floorNames[floorImage.key] : S.floor === 'auto' ? 'Автоэтаж' : 'Общий план';
  let zooms =
    '<div class="dock zoom">' +
    ib('zoomIn', 'plus', 'Приблизить') +
    (mini ? '' : '<span id="pct" class="mono"></span>') +
    ib('zoomOut', 'minus', 'Отдалить') +
    ib('follow', 'focus', S.edgePeers ? 'К игроку' : 'К отряду') +
    (mini ? '' : ib('fit', 'expand', 'Вся карта')) +
    '</div>';
  let f = fix();
  $('#hud').innerHTML =
    zooms +
    (S.view3d && !mini && !picking && !preview && !selectedItem && !replaying
      ? '<div class="dock orbit">' +
        autoYawButton() +
        btn('north', '↑ Север', '', 'Вернуть камеру на север') +
        '</div>'
      : '') +
    clockBadge() + nearbyPhoto(f?.p) + zoneWarning(f?.p) +
    (!mini && S.layers.includes('heat')
      ? '<div class="glass heatKey">' +
        (visible.some((s) => s.type === 'spawn')
          ? '<i></i>Прогноз от спавнов'
          : 'Нет данных о спавнах') +
        '</div>'
      : '') +
    (mini
      ? '<div class="miniInfo glass mono">' +
        (f ? f.p.map(Math.round).join(' / ') + ' · ' + floor : 'Жду снимок') +
        '</div>'
      : '<div class="dock location">' +
        btn('maps', icon('map') + esc(m.name) + icon('down', 15), 'loc') +
        (layers.length ? btn('floors', esc(floor) + icon('down', 13), 'floor') : '') +
        '</div><div class="dock layers">' +
        btn(
          'view3d',
          '3D',
          S.view3d ? 'active' : '',
          S.view3d ? 'Вернуться в 2D' : '3D-карта · вращение правой кнопкой мыши',
        ) +
        btn('layers', icon('layers') + 'Слои') +
        '</div>' +
        '<div class="dock legend">' +
        Object.keys(titles)
          .slice(0, 5)
          .map((k) =>
            btn(
              'layer:' + k,
              '<i style="--c:' + colors[k] + '"></i>' + titles[k],
              S.layers.includes(k) ? '' : 'off',
            ),
          )
          .join('') +
        '</div>' +
        (picking
          ? '<div class="glass pickinfo">Укажите старт на карте · Esc отмена</div>'
          : replaying
            ? '<div class="dock pickinfo">' +
              ib('play', replayTimer ? 'pause' : 'play', 'Воспроизведение') +
              '<input id="frame" type="range" min="0" max="' +
              (track.length - 1) +
              '" value="' +
              frame +
              '">' +
              ib('end', 'close', 'Завершить повтор') +
              '</div>'
            : preview
              ? previewControls()
              : selectedItem
                ? '<div class="dock pickinfo">' +
                  esc(market.by[selectedItem]?.short) +
                  ib('next', 'right', 'Следующая точка') +
                  ib('clear', 'close', 'Снять выделение') +
                  '</div>'
                : ''));
  tickClock();
  draw();
}
let lootIndex = 0;
function buildMarkers() {
  visible = [];
  spots.forEach((s, i) => {
    if (['spawn', 'cache', 'lock'].includes(s.kind))
      visible.push({
        id: 's' + i,
        i,
        type: s.kind,
        name: s.name,
        p: s.p,
        text: s.key || 'Возможный спавн ЧВК',
        ...(s.kind === 'lock' && { level:s.level, extra:s.extra, open:openedDoors.has(i) }),
      });
  });
  for (let [i, s] of (plan.exits || []).entries())
    visible.push({
      id: 'e' + i,
      name: s.name,
      p: s.p,
      text: (readExits.length ? 'По снимку · ' : '') + (s.extra || 'Возможный выход'),
      type: 'exit',
    });
  const pile = [];
  for (let [i, q] of (plan.order || []).entries()) {
    if (q.kind === 'transit' && S.layers.includes('transit')) continue;
    const pts = q.p ? [q.p] : q.points;
    for (let p of pts) {
      let o = pile.find((v) => Math.hypot(p[0] - v.p[0], p[1] - v.p[1]) < 1);
      if (o) {
        o.text += ' · ' + q.text;
        continue;
      }
      pile.push({
        id: 'g' + i,
        name: q.name,
        text: q.text,
        p,
        type: q.kind === 'exit' ? 'exit' : 'goal',
        number: q.p && S.layers.includes('route') ? i + 1 : null,
      });
    }
  }
  visible.push(...pile);
  if (market && S.layers.includes('needed')) visible.push(...neededLoot());
  if (market)
    for (let id of new Set([selectedItem, ...S.stars])) {
      if (!id) continue;
      for (let [i, p] of (market.spots[id]?.[m.id] || []).entries())
        visible.push({
          id: id + i,
          p,
          name: market.by[id]?.name,
          type: 'loot',
          text: 'Возможная точка лута',
        });
    }
}
function redraw() {
  buildMarkers();
  hud();
  header();
  if (!mini) {
    panel();
    send('sync', {
      payload: {
        event: 'sync',
        raidNumber,
        m,
        spots: [],
        layers,
        S,
        raid,
        approaches: S.layers.includes('heat') ? approaches : null,
        track: replaying ? track.slice(Math.max(0, frame - 399), frame + 1) : track.slice(-400),
        replaying,
        members,
        autoLayers,
        visible,
        plan: { order: plan.order, evac: replaying ? null : plan.evac },
      },
    });
  }
  draw();
}
function save() {
  send('save', { profile: readExits.length ? { ...S, exit: '' } : S });
}
// Keep the original journal at the root so existing profiles require no conversion.
const characters = { main: 'Основной', seasonal: 'Сезонный' };
function questLog(character = S.character) {
  return character === 'seasonal' ? S.seasonal : S;
}
function update() {
  if (!m || mini) return;
  if (!$('#float [data-a^="timer:"], #playerOffset:focus, #float [data-a^="destination:"], #float .doorMeta, #float .doorRow, #float .tripStops, #float .neededList')) popup();
  save();
  requestPlan();
}
function requestPlan() {
  let f = fix();
  send('plan', {
    sharedGoals: sharing() ? myObjectives() : [],
    character: S.character,
    request: {
      map: S.map,
      roads: S.roads,
      safe: !!S.safe,
      squadGoals: [...squadObjectives().keys()],
      transit: nextTransit(),
      active: questLog().active,
      done: questLog().done,
      checked: questLog().checked,
      rooms: S.rooms,
      visited: S.visited,
      start: S.start,
      origin: !replaying && inMap(f?.p) ? f.p : S.start,
      level: playerLevel(),
      floorChoices: S.floorChoices,
      exit: S.exit,
      readExits,
      side: S.side,
    },
  });
}
function beginRaid(start) {
  const id = start?.map;
  raidNumber++;
  beginScanRaid(start?.since ?? start?.startedAt);
  readExits = [];
  stopReplay();
  popup();
  $('#photoDialog').close();
  picking = false;
  raid = S.autoTimer && start
    ? { end: start.startedAt + start.minutes * 60000, left: null, estimated: true }
    : { end: 0, left: null };
  preview = null;
  track = live = [];
  members = [];
  plan = {};
  lookYaw = null;
  S.start = null;
  S.visited = [];
  openedDoors.clear();
  S.exit = '';
  autoLayers = [];
  if (id) {
    if (id !== S.map) S.floorChoices = {};
    advanceTrip(id);
    S.map = id;
    S.floor = 'auto';
    selectedItem = '';
    chooseMap();
    openPage('map');
    toast('Новый рейд · ' + m.name);
  } else if (S.floor === 'auto') applyFloor();
  send(id ? 'beginRaid' : 'new');
  resetView();
  update();
}
function switchMap(id) {
  if (!cat.maps.some((x) => x.id === id)) return false;
  if (id !== S.map) {
    if (
      (track.length || S.start || raid.end || raid.left !== null) &&
      !confirm('При смене карты сбросятся спавн, таймер и путь рейда. Продолжить?')
    )
      return false;
    stopReplay();
    preview = null;
    advanceTrip(id);
    beginScanRaid();
    S.map = id;
    openedDoors.clear();
    readExits = [];
    raid = { end: 0, left: null };
    S.floor = 'auto';
    S.floorChoices = {};
    S.start = null;
    S.exit = '';
    S.visited = [];
    track = [];
    members = [];
    plan = {};
    chooseMap();
  }
  openPage('map');
  update();
  return true;
}
function inspect(o) {
  if (o?.type === 'lock') return doorCard(o);
  let s = spots[o.i];
  popup(
    '<div class="between"><h3>' +
      esc(o.name) +
      '</h3>' +
      ib('dismiss', 'close', 'Закрыть') +
      '</div><div class="hint">' +
      esc(o.text) +
      '</div>' +
      (s?.extra ? '<p class="spaced">' + esc(s.extra) + '</p>' : '') +
      (s?.kind === 'spawn' ? btn('spawn:' + o.i, 'Начать здесь', 'primary wide spaced') : '') +
      (o.type === 'exit'
        ? btn('setExit:' + encodeURIComponent(o.name), 'Выбрать выход', 'primary wide spaced')
        : ''),
  );
}
const roomTitle = (s) => (s.name === 'Запертое помещение' ? s.key : s.name);
function roomRow(s, i, full = false) {
  let added = roomActive(i);
  return (
    '<div class="row" data-a="inspect:' +
    i +
    '"><i class="tile">' +
    icon('room') +
    '</i><div class="grow"><b>' +
    esc(roomTitle(s)) +
    '</b><small>' +
    esc(s.name === 'Запертое помещение' ? 'Запертое помещение' : s.key) +
    '</small>' +
    (full && s.extra ? '<small>' + esc(s.extra) + '</small>' : '') +
    (full && plan.keys?.[s.key]
      ? '<small class="accent">' + esc(plan.keys[s.key].join(' · ')) + '</small>'
      : '') +
    '</div>' +
    ib(
      'room:' + i,
      added ? 'check' : 'plus',
      added ? 'Удалить' : 'Добавить в маршрут',
      added ? 'active' : 'soft',
    ) +
    '</div>'
  );
}
function roomList() {
  return spots
    .map((s, i) => ({ ...s, i }))
    .filter((s) => s.kind === 'lock')
    .sort(
      (a, b) =>
        Number(b.key.includes('Мечен')) - Number(a.key.includes('Мечен')) ||
        Number(!!b.extra) - Number(!!a.extra),
    );
}
const levels = ['Underground_Level', 'First_Floor', 'Second_Floor', 'Third_Floor', 'Fourth_Floor', 'Fifth_Floor'];
function playerLevel() {
  const f = fix();
  if (!f || replaying || !inMap(f.p)) return 1;
  const key = S.floor === 'auto' ? floorImage?.key : autoLayers[0];
  if (key === 'Basement' || key === 'Bunkers') return 0;
  if (key && levels.includes(key)) return levels.indexOf(key);
  if (m.id === 'interchange' && f.y < 25 && f.p[0] > -222 && f.p[0] < 120 && f.p[1] > -327 && f.p[1] < 218) return 0;
  return 1;
}
function levelName(n) {
  return n ? n + ' этаж' : m.id === 'interchange' ? 'Паркинг' : 'Подземный уровень';
}
function stairText(s) {
  return (s.to > s.from ? '↑ ' : '↓ ') + (m.id === 'interchange' ? 'Эскалатор' : 'Лестница') + ' · ' + levelName(s.to);
}
function nextFloor(o) {
  if (!o?.p || !layers.length || o.kind === 'exit' || o.kind === 'transit') return '';
  const note = o.stairs ? stairText(o.stairs) + ' · ' + Math.round(Math.hypot(
    o.stairs.p[0] - (fix()?.p || S.start)[0], o.stairs.p[1] - (fix()?.p || S.start)[1])) + ' м'
    : o.floor == null ? 'Указать этаж цели'
    : levelName(o.floor) + (o.floor !== playerLevel() ? ' · переход не размечен' : ' · на вашем этаже');
  return btn('chooseLevel', note + icon('down', 14), 'wide outlined spaced floorHint', 'Этаж первой цели');
}
function panel() {
  if (mini || !m) return;
  let prev = $('#panel .scroll')?.scrollTop || 0;
  let order = plan.order || [],
    items = Object.values(plan.items || {}),
    count = items.filter((s) => questLog().checked.includes(s.id)).length,
    goals = cat.quests.filter((q) => questLog().active.includes(q.id));
  let start = fix() || S.start,
    body = '',
    foot = '';
  let title = tab === 'route' ? 'План рейда' : tab === 'pack' ? 'Сборы' : 'Цели рейда';
  if (tab === 'route') {
    const shared = squadObjectives();
    const own = new Set(shared.size ? myObjectives() : []);
    if (!start)
      body =
        '<div class="hero">' +
        art +
        '<h3>Точка старта</h3><p>Сделайте снимок в игре или выберите спавн на карте.</p>' +
        btn('start', icon('pin', 16) + 'Указать старт', 'primary') +
        '</div>';
    else
      body =
        '<div class="between"><div><h2>' +
        Math.round(plan.length || 0) +
        ' м</h2><small>Точек в плане · ' +
        order.length +
        '</small></div>' +
        btn('start', icon('pin', 16) + 'Спавн', 'outlined') +
        '</div>';
    body =
      tabs('routing', { roads: 'Дороги', safe: 'Осторожно', direct: 'Прямо' }, S.safe ? 'safe' : S.roads ? 'roads' : 'direct') +
      (S.safe ? '<p class="hint">Обход известных мин и снайперов. Учитываются зоны боссов и прогноз от спавнов ЧВК.</p>' : '') +
      tripButton() +
      (S.layers.includes('needed') ? btn('needs', icon('bag',16) + 'Нужный лут · ' +
        (market ? 'точек ' + visible.filter(o => o.type === 'needed').length : 'Загрузка…'),
        'wide soft spaced') : '') +
      '<div class="spaced">' +
      body +
      '</div>' + (start ? nextFloor(order[0]) : '');
    if (
      start &&
      S.roads &&
      order.some((o, i) => o.p && routeGaps(i ? order[i - 1].p : fix()?.p || S.start, o).length)
    )
      body += S.safe ? '<p class="warn hint">Оранжевый пунктир — участок без расчёта обхода. Сверьте путь с картой.</p>'
        : '<p class="hint">Оранжевый пунктир — путь не найден, показано направление по прямой.</p>';
    if (order.length)
      body +=
        cap(start ? 'Порядок остановок' : 'В маршруте') +
        '<div class="list">' +
        order
          .map((q, i) => {
            let ready = q.needs.length && q.needs.every((id) => questLog().checked.includes(id));
            return (
              '<div class="row" data-a="focus:' +
              i +
              '"><span class="num">' +
              (q.kind === 'exit' ? icon('exit', 16) : q.kind === 'transit' ? '❯❯' : i + 1) +
              '</span><div class="grow"><b>' +
              esc(q.name) +
              '</b>' +
              (shared.has(q.id) ? '<small class="accent">' + (own.has(q.id) ? 'Вы · ' : '') +
                shared.get(q.id).join(' · ') + '</small>' : '') + '<small>' +
              esc(q.text) +
              '</small>' +
              (q.p
                ? '<small class="accent">' +
                  (Math.round(q.leg) || i === 0 ? Math.round(q.leg) + ' м' : 'Здесь же') +
                  '</small>'
                : '') +
              (q.needs.length
                ? '<small class="' +
                  (ready ? 'accent' : 'warn') +
                  '">' +
                  (ready
                    ? 'Собрано'
                    : 'Взять · ' + esc(q.needs.map((id) => plan.items[id].name).join(' + '))) +
                  '</small>'
                : '') +
              '</div>' +
              photoButton(q.id) +
              (['exit','transit'].includes(q.kind) || (shared.has(q.id) && !own.has(q.id))
                ? '' : btn('complete:' + i, tick(false), 'square', 'Выполнено')) +
              '</div>'
            );
          })
          .join('') +
        '</div>';
    if (plan.free?.length)
      body += btn(
        'tab:goals',
        'Без точной метки · ' + plan.free.length + icon('right', 14),
        'soft wide spaced',
      );
    if (!order.some((s) => s.kind !== 'exit')) {
      let list = roomList()
        .filter((s) => !S.rooms.includes(m.id + '/' + s.i))
        .slice(0, 3);
      if (list.length)
        body +=
          cap('Комнаты на карте') +
          '<div class="list">' +
          list.map((s) => roomRow(s, s.i)).join('') +
          '</div>';
      body += btn('page:tasks', icon('plus', 16) + 'Добавить задание', 'outlined wide spaced');
    }
    foot =
      (readExits.length ? btn('clearExits', 'По снимку · ' + readExits.length + ' · Сбросить', 'soft wide') : '') +
      (nextTransit()
        ? btn('trip:stop', 'Вернуться к выходам', 'soft wide')
        : plan.exits?.length
        ? '<select id="exit">' +
          opt('', 'Выход · авто', !S.exit) +
          plan.exits.map((s) => opt(s.name, s.name, s.name === S.exit)).join('') +
          '</select>'
        : '<div class="hint">' +
          (S.side === 'none'
            ? 'Выходы отключены'
            : !S.start
              ? 'Выходы появятся после выбора спавна'
              : 'Нет подходящих выходов') +
          '</div>') +
      btn(
        'tab:pack',
        icon('bag') +
          'К сборам' +
          (items.length ? ' · ' + count + '/' + items.length : '') +
          icon('arrow', 16),
        'wide ' + (items.length ? 'primary' : 'soft'),
      );
  } else if (tab === 'pack') {
    body =
      '<div class="between"><h3>Собрано ' +
      count +
      ' / ' +
      items.length +
      '</h3>' +
      btn('rest', rest ? 'Показать всё' : 'Что осталось', rest ? 'active' : 'soft') +
      '</div><div class="progress"><i style="width:' +
      (100 * count) / (items.length || 1) +
      '%"></i></div>';
    const labels = {
      gear: 'Надеть для устранений',
      plant: 'Заложить',
      marker: 'Установить маркер',
      key: 'Ключи',
      item: 'Взять с собой',
    };
    for (let [k, label] of Object.entries(labels)) {
      let group = items.filter((s) => s.kind === k && (!rest || !questLog().checked.includes(s.id)));
      if (!group.length) continue;
      body +=
        cap(label) +
        '<div class="list">' +
        group
          .map((s) =>
            checkRow(
              s.id,
              s.count + ' × ' + s.name,
              (s.name.includes(' / ') ? 'На выбор · ' : '') + s.from.join(', '),
            ),
          )
          .join('') +
        '</div>';
    }
    if (!items.length)
      body +=
        '<p class="empty">Добавьте комнаты или задания. Здесь появятся известные требования для этой карты.</p>' +
        btn('page:room', 'Выбрать ключи', 'outlined wide');
    if (rest && count === items.length && count) body += '<p class="accent">Все позиции собраны</p>';
    foot = btn('tab:route', 'К маршруту ' + icon('arrow'), 'primary wide');
  } else {
    body = btn('page:tasks', icon('tasks') + 'Журнал заданий', 'outlined wide');
    body += squadList();
    if (!goals.length)
      body += '<p class="empty">Выберите задание в журнале и включите отслеживание.</p>';
    for (const q of goals)
      body +=
        cap(q.name) +
        '<div class="list">' +
        q.goals
          .map((o) =>
            checkRow(
              o.id,
              o.text,
              o.maps
                .map((id) => cat.maps.find((x) => x.id === id)?.name)
                .filter(Boolean)
                .join(' · '),
              goalLink(q, o),
            ),
          )
          .join('') +
        '</div>';
    foot = btn('maps', 'Подобрать локацию', 'primary wide');
  }
  $('#panel').innerHTML =
    '<div class="panelhead"><div class="between"><h2>' +
    title +
    '</h2>' + (S.character === 'seasonal'
      ? btn('page:tasks', 'Сезонный', 'seasonTag', 'Переключить персонажа в журнале') : '') +
    ib('new', 'refresh', 'Новый рейд', 'soft') +
    '</div>' +
    tabs('tab', { route: 'Маршрут', pack: 'Сборы', goals: 'Цели' }, tab) +
    '</div><div class="scroll">' +
    body +
    '</div><div class="foot">' +
    foot +
    '</div>';
  $('#panel .scroll').scrollTop = prev;
}
function checkRow(id, name, text, link) {
  let done = questLog().checked.includes(id);
  return (
    '<div class="row ' +
    (done ? 'taken' : '') +
    '" data-a="check:' +
    esc(id) +
    '">' +
    tick(done) +
    '<div class="grow"><b>' +
    esc(name) +
    '</b><small>' +
    esc(text) +
    '</small></div>' +
    photoButton(id) +
    (link ? ib(link, 'focus', 'Показать на карте') : '') +
    '</div>'
  );
}
function mapsMenu() {
  let rank = plan.rank || [],
    list = cat.maps
      .slice()
      .sort(
        (a, b) =>
          (rank.findIndex((x) => x[0] === a.id) + 1 || 99) -
          (rank.findIndex((x) => x[0] === b.id) + 1 || 99),
      );
  popup(
    '<h3>Выбор локации</h3>' +
      list
        .map((x) => {
          let score = rank.find((r) => r[0] === x.id);
          return btn(
            'map:' + x.id,
            icon('pin', 15) +
              esc(x.name) +
              (score ? '<span class="pill green">' + score[1][0] + ' зад.</span>' : '') +
              (x.id === m.id ? icon('check', 14) : ''),
            'wide ' + (x.id === m.id ? 'active' : ''),
          );
        })
        .join(''),
  );
}
function previewOffset(value) {
  S.playerOffset = value;
  if (S.view3d && S.autoYaw && inMap(fix()?.p)) {
    follow = true;
    fitTeam();
  }
}
function layerMenu() {
  const camera = S.view3d
    ? cap('Камера 3D') +
      autoYawButton(true) +
      btn('nav:clearView', tick(S.clearView) + 'Прозрачные здания', 'wide') +
      '<label class="pref">Ниже центра<input type="range" class="grow" id="playerOffset" min="0" max="20" value="' +
      S.playerOffset +
      '"' +
      (S.autoYaw ? '' : ' disabled') +
      '><b>' +
      S.playerOffset +
      '%</b></label>' +
      '<div class="hint">0% — по центру. Чем больше значение, тем больше видно впереди.</div>' +
      cap('Наклон · высота зданий условная') +
      tabs('tilt', { 35: '35°', 50: '50°', 60: '60°' }, String(S.tilt))
    : '';
  popup(
    '<h3>Слои карты</h3>' +
      btn('nav:dynamicDetail', tick(S.dynamicDetail) + 'Динамическая детализация', 'wide') +
      btn('nav:landmarks', tick(S.landmarks) + 'Названия зданий', 'wide') +
      btn('nav:autoZoom', tick(S.autoZoom) + 'Автомасштаб в зданиях', 'wide') +
      btn('nav:edgePeers', tick(S.edgePeers) + 'Стрелки напарников по краям', 'wide') +
      camera +
      Object.entries(titles)
        .map(([k, v]) => {
          const count = k === 'transit' ? (transits[m.id]?.length || 0) : zoneCount(k);
          if (k === 'needed') return btn('layer:needed',tick(S.layers.includes(k)) +
            '<span style="color:'+colors.needed+'">◆</span>' + v + ' · задания и покупки','wide');
          const symbol = k === 'transit' ? '❯❯' : '●';
          return btn('layer:' + k, tick(S.layers.includes(k)) +
            (count == null ? v : '<span style="color:'+colors[k]+'">' + symbol + '</span>' +
              v + ' · ' + (count || 'нет данных')), 'wide');
        })
        .join('') +
      '<div class="hint">Предупреждения до 30 м по последнему снимку, без учёта высоты. Зоны могут быть неполными. Боссы и тепловая карта показывают возможные места появления и направления движения.</div>' +
      cap('Режим выходов') +
      tabs('side', { pmc: 'ЧВК', scav: 'Дикий', none: 'Скрыть' }, S.side),
    true,
  );
}
function stopReplay() {
  clearInterval(replayTimer);
  replayTimer = null;
  if (replaying) {
    track = live;
    replaying = false;
  }
}
let live = [],
  preview = null;
function showGoal(id, loc, goalId) {
  const quest = cat.quests.find((q) => q.id === id);
  if (!quest) return;
  const points = [];
  for (const goal of quest.goals) {
    if (goalId && goal.id !== goalId) continue;
    for (const p of goal.points[loc] || []) {
      let point = points.find((pt) => pt.p[0] === p[0] && pt.p[1] === p[1]);
      if (!point) {
        point = { p, goals: [] };
        points.push(point);
      }
      point.goals.push(goal);
    }
  }
  if (!points.length) return;
  const query = page === 'tasks' ? term : '';
  if (!switchMap(loc)) return;
  if (replaying) {
    stopReplay();
    header();
    update();
  }
  selectedItem = '';
  const next = points.findIndex((pt) => pt.goals.some((o) => !questLog().checked.includes(o.id)));
  preview = { quest, points, index: Math.max(0, next), query };
  stepGoal(0);
}
function stepGoal(delta) {
  const n = preview.points.length;
  preview.index = (preview.index + n + delta) % n;
  focus(preview.points[preview.index].p, 3.5);
  hud();
}
function previewControls() {
  const { quest, points, index } = preview;
  const text = points[index].goals.map((o) => o.text).join(' · ');
  return (
    '<div class="dock pickinfo quest-preview">' +
    ib('backToQuest', 'tasks', 'Вернуться к заданию') +
    btn(
      'stepGoal:0',
      '<span class="clip accent">' +
        esc(quest.name) +
        '</span><span class="clip">' +
        esc(text) +
        '</span>',
      'quest-caption',
      text,
    ) +
    photoButton(points[index].goals.find(o => photos[o.id])?.id) +
    (points.length > 1
      ? ib('stepGoal:-1', 'right', 'Предыдущая точка', 'prev') +
        '<span class="mono">' +
        (index + 1) +
        ' / ' +
        points.length +
        '</span>' +
        ib('stepGoal:1', 'right', 'Следующая точка')
      : '') +
    ib('clear', 'close', 'Снять выделение') +
    '</div>'
  );
}
function action(a) {
  if (a.startsWith('scan:')) return scanAction(a.slice(5));
  if (a.startsWith('trip:')) return tripMenu(...a.slice(5).split(':'));
  let pos = a.indexOf(':'),
    k = pos < 0 ? a : a.slice(0, pos),
    v = a.slice(pos + 1);
  if (['quit', 'mini', 'show', 'toggle', 'folder', 'pass', 'archive', 'prices'].includes(k)) {
    send(k);
    return;
  }
  switch (k) {
    case 'photo':
      showPhoto(v);
      break;
    case 'photoStep':
      stepPhoto(+v);
      break;
    case 'closePhoto':
      $('#photoDialog').close();
      break;
    case 'page':
      openPage(v);
      break;
    case 'squad':
      openPage('gear');
      $('#peers').focus();
      break;
    case 'maps':
      mapsMenu();
      break;
    case 'map':
      switchMap(v);
      break;
    case 'layers':
      layerMenu();
      break;
    case 'nav':
      if (!['autoZoom', 'edgePeers', 'clearView', 'dynamicDetail', 'landmarks'].includes(v)) break;
      S[v] = !S[v];
      if (v !== 'clearView') fitTeam();
      save();
      redraw();
      layerMenu();
      break;
    case 'chooseLevel': {
      const first = plan.order?.[0];
      if (!first) break;
      const options = new Set([1, ...layers.map(f => Math.max(0,levels.indexOf(f[1])))]);
      if (m.id === 'interchange') options.add(0);
      popup('<h3>Этаж цели</h3><p>' + esc(first.name) + '</p>' +
        ['auto', ...[...options].sort()].map(n => btn('destination:' + n + ':' + first.id,
          (n === 'auto' ? 'По данным карты' : levelName(n)) +
          ((S.floorChoices[first.id] ?? 'auto') === n ? icon('check') : ''), 'wide')).join('') +
        '<p class="hint">Переходы отмечены только на участках с известными лестницами.</p>');
      break;
    }
    case 'destination': {
      const id = v.slice(v.indexOf(':') + 1), floor = v.split(':')[0];
      if (floor === 'auto') delete S.floorChoices[id];
      else S.floorChoices[id] = +floor;
      popup();
      update();
      break;
    }
    case 'autoYaw': {
      const menuOpen = !!$('#float [data-a="autoYaw"]');
      if (S.autoYaw) S.yaw = cameraYaw();
      S.autoYaw = !S.autoYaw;
      lookYaw = null;
      fitTeam();
      save();
      redraw();
      if (menuOpen) layerMenu();
      break;
    }
    case 'north':
      S.autoYaw = false;
      lookYaw = null;
      S.yaw = 0;
      fitTeam();
      save();
      redraw();
      break;
    case 'view3d':
      popup();
      if (sceneUnavailable) return toast('Аппаратное 3D недоступно. Проверьте ускорение WebView2.');
      S.view3d = !S.view3d;
      lookYaw = null;
      if (!S.view3d) releaseScene();
      fitTeam();
      save();
      redraw();
      break;
    case 'tilt':
      S.tilt = +v;
      fitTeam();
      save();
      redraw();
      layerMenu();
      break;
    case 'routing':
      S.safe = v === 'safe';
      S.roads = v !== 'direct';
      update();
      break;
    case 'clock':
      clockMenu();
      break;
    case 'timer':
      timerAction(v);
      break;
    case 'needs': {
      if (!market) return;
      const needs = [...keepIndex(true)];
      const here = needs.filter(([id]) => market.spots[id]?.[m.id]?.length);
      popup('<div class="between neededList"><h3>Нужный лут</h3>' + ib('dismiss','close','Закрыть') +
        '</div><p class="hint">Активные задания и покупки. Добавьте улучшения убежища в покупки, чтобы увидеть нужные предметы. Показаны возможные места появления вне контейнеров.</p>' +
        cap(m.name + ' · предметов с точками ' + here.length + ' из ' + needs.length) +
        here.map(([id,reasons]) => '<div class="row" data-a="find:' + id + ',' + m.id +
          '"><div class="grow"><b>' + esc(market.by[id].name) + '</b><small>' +
          esc(reasons.join(' · ')) + '</small></div>' + icon('focus',16) + '</div>').join('') +
        btn('page:hide', 'Убежище и покупки','outlined wide spaced'),true);
      break;
    }
    case 'layer':
      toggle(S.layers, v);
      if (v === 'needed' && !market && S.layers.includes(v)) send('economy');
      save();
      redraw();
      if ($('#float').innerHTML) layerMenu();
      break;
    case 'clearExits':
      readExits = [];
      S.exit = '';
      update();
      break;
    case 'side':
      if (S.side !== v) readExits = [];
      S.side = v;
      S.exit = '';
      update();
      break;
    case 'floors':
      popup(
        [['auto', 'Автоэтаж'], ['base', 'Общий план'], ...layers.map((f) => [f[1], floorNames[f[1]]])]
          .map(([key, t]) => btn('floor:' + key, t + (key === S.floor ? icon('check') : ''), 'wide'))
          .join(''),
      );
      break;
    case 'floor':
      S.floor = v;
      popup();
      if (v === 'base') resetView();
      applyFloor(true);
      save();
      redraw();
      break;
    case 'dismiss':
      popup();
      break;
    case 'fit':
      follow = false;
      target = { x: 0.5, y: 0.5, z: 1 };
      draw();
      break;
    case 'follow':
      preview = null;
      resetView();
      hud();
      break;
    case 'zoomIn':
      zoom(1.34);
      break;
    case 'zoomOut':
      zoom(0.746);
      break;
    case 'start':
      picking = !picking;
      popup();
      hud();
      break;
    case 'spawn':
      readExits = [];
      S.start = spots[v].p;
      S.exit = '';
      update();
      break;
    case 'setExit':
      if (nextTransit()) questLog().trip = [];
      S.exit = decodeURIComponent(v);
      update();
      break;
    case 'tab':
      tab = v;
      panel();
      $('#panel .scroll').scrollTop = 0;
      break;
    case 'rest':
      rest = !rest;
      panel();
      break;
    case 'focus': {
      let o = plan.order[v];
      focus(o.p || o.points[0]);
      break;
    }
    case 'door': {
      const door = visible.find(x => x.type === 'lock' && x.i === +v);
      if (!door) break;
      focus(door.p, Math.max(6, Math.min(18,target.z)));
      doorCard(door);
      break;
    }
    case 'opened': {
      if (mini) {
        send('doorAction', {map:m.id, i:+v, kind:k});
        popup();
        break;
      }
      if (spots[v]?.kind !== 'lock') break;
      if (openedDoors.has(+v)) openedDoors.delete(+v);
      else openedDoors.add(+v);
      redraw();
      if ($('#float .doorMeta')) doorCard(visible.find(o => o.i === +v));
      break;
    }
    case 'room': {
      if (mini) {
        send('doorAction', {map:m.id, i:+v, kind:k});
        popup();
        break;
      }
      if (spots[v]?.kind !== 'lock') break;
      popup();
      let id = m.id + '/' + v;
      if (roomActive(v) || !S.rooms.includes(id)) toggle(S.rooms, id);
      S.visited = S.visited.filter((x) => x !== id);
      update();
      if (page !== 'map') renderPage();
      break;
    }
    case 'inspect':
      openPage('map');
      if (spots[v]?.kind === 'lock') return action('door:' + v);
      focus(spots[v].p);
      inspect(visible.find((x) => x.id === 's' + v));
      break;
    case 'complete': {
      let o = plan.order[v];
      if (!o || (o.kind !== 'room' && !myObjectives().includes(o.id))) break;
      toggle(o.kind === 'room' ? S.visited : questLog().checked, o.id);
      update();
      break;
    }
    case 'check':
      toggle(questLog().checked, v);
      update();
      if (page === 'tasks') renderPage();
      break;
    case 'showGoal':
      showGoal(...v.split(','));
      break;
    case 'stepGoal':
      stepGoal(+v);
      break;
    case 'backToQuest': {
      const { quest, query } = preview;
      openPage('tasks');
      term = query;
      selected = quest.id;
      if (mode === 'done' && !questLog().done.includes(selected)) mode = 'all';
      if (trader !== quest.trader) trader = '';
      renderPage();
      $('#left .active')?.scrollIntoView({ block: 'nearest' });
      break;
    }
    case 'new':
      if (
        !(S.start || track.length || raid.end || raid.left !== null) ||
        confirm('Сбросить спавн, таймер, путь и посещённые комнаты? Задания сохранятся.')
      ) {
        beginRaid();
      }
      break;
    case 'clear':
      preview = null;
      selectedItem = '';
      redraw();
      break;
    case 'next': {
      let ps = market.spots[selectedItem]?.[m.id];
      if (ps?.length) focus(ps[++lootIndex % ps.length]);
      break;
    }
    case 'end':
      stopReplay();
      resetView();
      update();
      break;
    case 'play':
      if (replayTimer) {
        clearInterval(replayTimer);
        replayTimer = null;
      } else {
        if (frame >= track.length - 1) frame = 0;
        replayTimer = setInterval(() => {
          if (frame >= track.length - 1) {
            clearInterval(replayTimer);
            replayTimer = null;
          } else frame++;
          fitTeam();
          redraw();
        }, 1100);
      }
      hud();
      break;
    default:
      pageAction(k, v);
  }
}
document.addEventListener('click', (e) => {
  let b = e.target.closest('[data-a]');
  if (!e.target.closest('#float,.layers,.location,#map')) popup();
  if (b) action(b.dataset.a);
});
$('#bar').onpointerdown = (e) => {
  if (!e.target.closest('button')) send('drag');
};
document.addEventListener('keydown', (e) => {
  if ($('#photoDialog').open) {
    if (e.key === 'ArrowLeft') stepPhoto(-1);
    if (e.key === 'ArrowRight') stepPhoto(1);
    return;
  }
  if (e.key === 'Escape') {
    popup();
    picking = false;
    hud();
    if (page !== 'map') openPage('map');
    else if (replaying) action('end');
    else if (preview || selectedItem) action('clear');
  }
  if (e.ctrlKey && e.key === 'f' && !mini) {
    e.preventDefault();
    openPage('loot');
    $('#query')?.focus();
  }
});
function receive(msg) {
  switch (msg.event) {
    case 'raidStart':
      if (!mini && cat.maps.some(loc => loc.id === msg.map)) beginRaid(msg);
      break;
    case 'update': {
      const ready = msg.state === 'ready' && updates.state !== 'ready';
      updates = msg;
      if (m) header();
      if ($('#updates')) $('#updates').innerHTML = updateCard();
      if (ready) toast('Готово обновление ' + msg.message + ' · Настройки');
      break;
    }
    case 'import': {
      const log = questLog(msg.character);
      const known = new Set(cat.quests.map((q) => q.id)),
        goals = new Set(cat.quests.flatMap((q) => q.goals.map((o) => o.id)));
      log.done = [...new Set([...log.done, ...msg.done.filter((id) => known.has(id))])];
      log.active = [...new Set([...log.active, ...msg.active.filter((id) => known.has(id))])].filter(
        (id) => !log.done.includes(id),
      );
      log.checked = [...new Set([...log.checked, ...msg.checked.filter((id) => goals.has(id))])];
      update();
      if (page === 'tasks') renderPage();
      toast('Журнал объединён · в плане ' + log.active.length + ' · выполнено ' + log.done.length);
      break;
    }
    case 'init':
      cat = msg.catalog;
      S = {
        map: 'customs',
        floor: 'auto',
        side: 'pmc',
        playerHalo: true,
        landmarks: true,
        dynamicDetail: true,
        nearPhotos: true,
        autoZoom: true,
        clearView: true,
        edgePeers: true,
        floorChoices: {},
        pace: 2.5,
        reserve: 2,
        roads: true,
        view3d: false,
        autoYaw: true,
        tilt: 50,
        yaw: 0,
        minutes: 40,
        autoTimer: true,
        character: 'main',
        seasonal: { active: [], done: [], checked: [] },
        layers: ['lock', 'cache', 'goal', 'exit', 'route', 'trail'],
        rooms: [],
        visited: [],
        active: [],
        done: [],
        checked: [],
        stars: [],
        projects: [],
        choices: {},
        have: {},
        start: null,
        exit: '',
        ...msg.profile,
      };
      S.tilt = Math.min(68, Math.max(12, Number(S.tilt) || 50));
      if (!S.zoneLayersAdded) {
        S.layers = [...new Set([...S.layers, 'mine', 'sniper', 'boss'])];
        S.zoneLayersAdded = true;
      }
      if (!S.transitLayerAdded) {
        if (!S.layers.includes('transit')) S.layers.push('transit');
        S.transitLayerAdded = true;
      }
      migrateRooms(S, cat.spots.interchange);
      if (![1.5, 2.5, 4].includes(S.pace)) S.pace = 2.5;
      if (![1, 2, 3, 5].includes(S.reserve)) S.reserve = 2;
      if (!Number.isInteger(S.playerOffset) || S.playerOffset < 0 || S.playerOffset > 20)
        S.playerOffset = 10;
      S.yaw = Number.isFinite(S.yaw) ? S.yaw % 360 : 0;
      chooseMap();
      header();
      update();
      if (S.stars.length || S.layers.includes('needed')) send('economy');
      break;
    case 'mapAwake':
      mapAwake = msg.active;
      if (mapAwake) draw();
      else releaseScene();
      break;
    case 'overview':
      if (mini) {
        overview = msg.active;
        if (overview) $('#photoDialog').close();
        document.body.classList.toggle('overview', overview);
        if (!overview) fitTeam();
        popup();
        hover = null;
        $('#tip').style.display = 'none';
        draw();
      }
      break;
    case 'doorAction':
      if (!mini && msg.map === m.id && spots[msg.i]?.kind === 'lock' && ['opened','room'].includes(msg.kind))
        action(msg.kind + ':' + msg.i);
      break;
    case 'playerOffset':
      previewOffset(msg.value);
      break;
    case 'orbit':
      if (!mini && S.view3d && !drag) {
        S.autoYaw = msg.autoYaw;
        if (!S.autoYaw) lookYaw = null;
        S.yaw = msg.yaw;
        S.tilt = msg.tilt;
        fitTeam();
        save();
        redraw();
      }
      break;
    case 'sync': {
      let same = m?.id === msg.m.id,
        level = S.floor,
        last = fix()?.t;
      if (!same || msg.raidNumber !== raidNumber) $('#photoDialog').close();
      raidNumber = msg.raidNumber;
      if (drag?.orbit && same) {
        msg.S.tilt = S.tilt;
        msg.S.yaw = S.yaw;
        msg.S.autoYaw = S.autoYaw;
      }
      if (!msg.S.autoYaw || !msg.S.view3d || !msg.track.length) lookYaw = null;
      ({ m, layers, S, track, members, autoLayers, visible, plan, raid, replaying } = msg);
      if (replaying) frame = track.length - 1;
      if (sceneUnavailable) S.view3d = false;
      if (!S.view3d && scene) releaseScene();
      if (!same) {
        popup();
        cat = { maps: [m], floors: layers, spots: { [m.id]: [] } };
        let az = autoLayers;
        chooseMap();
        autoLayers = az;
      }
      approaches = msg.approaches;
      if (!same || level !== S.floor || (S.floor === 'auto' && last !== fix()?.t)) applyFloor();
      if (last !== fix()?.t) follow = true;
      fitTeam();
      header();
      hud();
      break;
    }
    case 'terrain':
      if (msg.map === m.id) {
        approaches = msg.lines;
        heatImage = null;
        requestPlan();
      }
      break;
    case 'plan':
      if (msg.map === m.id && msg.character === S.character) {
        plan = msg.plan;
        redraw();
      }
      break;
    case 'track': {
      hasFolder = msg.found;
      live = msg.track;
      if (replaying) break;
      track = live;
      autoLayers = msg.layers;
      let p = fix()?.p;
      if (inMap(p) && !S.start) {
        let starts = spots
          .filter((s) => s.kind === 'spawn')
          .map((s) => [s, Math.hypot(p[0] - s.p[0], p[1] - s.p[1])])
          .sort((a, b) => a[1] - b[1]);
        if (starts[0]?.[1] <= 50) S.start = starts[0][0].p;
      }
      if (S.floor === 'auto') applyFloor();
      if (p && !preview) {
        follow = true;
        fitTeam();
      }
      header();
      update();
      break;
    }
    case 'peers':
      const oldGoals = S.includeSquad && [...squadObjectives().keys()].sort().join();
      members = msg.members;
      if (S.includeSquad && oldGoals !== [...squadObjectives().keys()].sort().join()) requestPlan();
      if (!preview && (!S.edgePeers || !inMap(fix()?.p))) {
        follow = true;
        fitTeam();
      }
      redraw();
      if (page === 'gear') renderPeers();
      break;
    case 'shotState':
      W.shotState = msg.state;
      if (mini) W.shots = msg.shots;
      header();
      if ($('#shotStatus')) {
        $('#shotStatus').textContent = shotStatus();
        $('#shotStatus').classList.toggle('warn', !!shotWarnings[W.shotState]);
      }
      break;
    case 'windows':
      const wasSharing = !mini && m && sharing();
      W = msg;
      if (!mini && m && wasSharing !== sharing()) requestPlan();
      header();
      if (page === 'gear') renderPage();
      break;
    case 'mini':
      miniOpen = msg.visible;
      header();
      break;
    case 'economy':
      market = msg.data;
      market.by = Object.fromEntries(market.items.map((x) => [x.id, x]));
      quotes = msg.quotes;
      redraw();
      if (['loot', 'hide', 'room'].includes(page)) renderPage();
      if (page === 'scan' && scan.mode === 'bag') scanResults();
      break;
    case 'prices':
      Object.assign(quotes, msg.values);
      if (['loot', 'hide', 'room'].includes(page)) renderPage();
      if (page === 'scan' && scan.mode === 'bag') scanResults();
      break;
    case 'history':
      historyShots = msg.shots;
      if (page === 'replay') renderPage();
      break;
    case 'toast':
      toast(msg.text);
      break;
    case 'ocr':
      scanResponse(msg);
      break;
    case 'key':
      if (msg.id === 10) {
        $('#photoDialog').close();
        openPage('scan');
        scanAction('latest');
        break;
      }
      action(['', '', '', 'page:tasks', 'follow', 'layer:route', 'layer:cache', 'page:loot'][msg.id]);
      break;
  }
}
if (mini) document.body.classList.add('mini');
window.chrome.webview.addEventListener('message', (e) => receive(e.data));
window.addEventListener('DOMContentLoaded', () => send('ready'));
