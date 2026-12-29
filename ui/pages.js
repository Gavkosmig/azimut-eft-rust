'use strict';
let mode = 'all',
  trader = '',
  near = false,
  term = '',
  starred = false,
  projectTab = 'H',
  groupIndex = 0,
  groups = [],
  keyCapture = -1;
const norm = (t) => String(t).toLowerCase().replace(/ё/g, 'е').replace(/[-" ]/g, '');
const match = (t) => norm(t).includes(norm(term));
const money = (x) =>
  x > 0 ? Math.round(x).toLocaleString('ru') + ' ₽' : x < 0 ? 'Не продаётся' : 'Нет цены';
const quote = (x) => quotes[x.id] || [x.price, x.scan, x.avg];
function openPage(id) {
  if (page === 'scan' && id !== page) resetScan();
  popup();
  if (id !== 'map') preview = null;
  picking = false;
  keyCapture = -1;
  if (id !== page) {
    term = '';
    selected = '';
    $('#toast').className = '';
  }
  page = id;
  header();
  hud();
  if (!market && ['loot', 'hide', 'room', 'scan'].includes(id)) send('economy');
  if (id === 'replay') send('recent');
  renderPage();
}
function renderPage() {
  let el = $('#screen');
  el.className = page === 'map' ? '' : 'open';
  if (page === 'map') {
    el.innerHTML = '';
    return;
  }
  let active = document.activeElement,
    typing = active?.id === 'query',
    cursor = active?.selectionStart;
  let offsets = ['#left', '#detail', '.grid'].map((x) => $(x)?.scrollTop || 0);
  let title = {
    tasks: 'Журнал заданий',
    room: 'Комнаты и ключи',
    loot: 'Лут и цены',
    scan: 'Сканер снимков',
    hide: 'Убежище и покупки',
    gear: 'Настройки',
    replay: 'Архив рейдов',
  }[page];
  let view = {
    tasks: journal,
    room: keyPage,
    loot: lootPage,
    scan: scanPage,
    hide: projectPage,
    gear: preferences,
    replay: historyPage,
  }[page]();
  el.innerHTML =
    '<div class="between"><div><div class="mono accent" style="margin-bottom:7px">' +
    esc(m.name) +
    ' / ' +
    pages[page][1] +
    '</div><h1>' +
    title +
    '</h1></div>' +
    (page === 'tasks' ? '<div class="characters" role="group" aria-label="Персонаж">' +
      tabs('character', characters, S.character) + '</div>' : '') +
    btn('page:map', icon('back') + 'К карте', 'outlined') +
    '</div>' +
    view;
  if (page === 'scan') mountScan();
  ['#left', '#detail', '.grid'].forEach((x, i) => {
    if ($(x)) $(x).scrollTop = offsets[i];
  });
  if (typing && $('#query')) {
    $('#query').focus();
    $('#query').setSelectionRange(cursor, cursor);
  }
}
const searchBox = (hint) =>
  '<input type="search" id="query" placeholder="' + hint + '" value="' + esc(term) + '">';
const split = (left, detail) =>
  '<div class="split"><div id="left">' +
  (left || '<div class="empty">Ничего не найдено</div>') +
  '</div><div id="detail">' +
  detail +
  '</div></div>';
const mapName = (id) => cat.maps.find((m) => m.id === id)?.name;
function goalMaps(o) {
  return cat.maps.filter((loc) => o.points[loc.id]?.length).map((loc) => loc.id);
}
function goalLink(q, o, loc = o.points[m.id]?.length ? m.id : goalMaps(o)[0]) {
  if (!loc) return '';
  return 'showGoal:' + q.id + ',' + loc + ',' + (o?.id || '');
}
function journal() {
  const filtered = cat.quests.filter(
    (q) =>
      match(q.name + ' ' + q.trader) &&
      (!trader || trader === q.trader) &&
      (!near || q.goals.some((o) => o.maps.includes(m.id) || o.points[m.id])),
  );
  let status = (q) => (questLog().done.includes(q.id) ? 'done' : questLog().active.includes(q.id) ? 'active' : 'all');
  let list = filtered.filter((q) => (mode === 'all' ? status(q) !== 'done' : status(q) === mode));
  const traders = [...new Set(cat.quests.map((q) => q.trader))].sort();
  const q = list.find((x) => x.id === selected) || list[0];
  let nav =
    '<div class="toolbar">' +
    searchBox('Поиск задания или торговца') +
    '<select id="trader">' +
    opt('', 'Все торговцы', !trader) +
    traders.map((t) => opt(t, t, t === trader)).join('') +
    '</select>' +
    btn('near', icon('pin', 14) + m.name, near ? 'active' : 'outlined') +
    tabs(
      'mode',
      {
        all: 'Каталог',
        active: 'В плане · ' + questLog().active.length,
        done: 'Выполнено · ' + questLog().done.length,
      },
      mode,
    ) +
    '</div>';
  if (!q)
    return (
      nav +
      '<div class="empty">' +
      (mode === 'done'
        ? 'Завершённые задания появятся здесь.'
        : 'Измените фильтры или выберите задание из каталога.') +
      '</div>'
    );
  let st = status(q);
  const locations = [...new Set(q.goals.flatMap(goalMaps))];
  let first = locations[0] || q.goals.flatMap((o) => o.maps).find(mapName) || m.id;
  let detail =
    '<div class="card cover" style="background-image:linear-gradient(90deg,#1d251dfc,#202920b3),url(https://maps.local/maps/' +
    first +
    '.png)"><div class="mono accent">' +
    esc(q.trader) +
    '</div><h2>' +
    esc(q.name) +
    '</h2><small>Уровень ' +
    q.level +
    '　 /　 ' +
    Number(q.xp).toLocaleString('ru') +
    ' опыта</small></div>';
  detail +=
    '<div class="actions quest-actions">' +
    locations
      .map((loc) =>
        btn(
          goalLink(q, null, loc),
          icon('pin', 16) +
            'Показать на карте' +
            (locations.length > 1 ? ' · ' + esc(mapName(loc)) : ''),
          'active',
          mapName(loc),
        ),
      )
      .join('') +
    (st === 'done'
      ? btn('restore:' + q.id, icon('back') + 'Вернуть в план', 'primary')
      : btn(
          'track:' + q.id,
          st === 'active' ? 'Снять отслеживание' : 'Отслеживать',
          st === 'active' ? 'outlined' : 'primary',
        ) + btn('finish:' + q.id, icon('check') + 'Завершить', 'outlined')) +
    '</div>' +
    (locations.length ? '' : '<small class="spaced">Для этого задания нет точных координат.</small>');
  detail +=
    cap('Цели задания') +
    '<div class="list">' +
    q.goals
      .map((o) => {
        let points = goalMaps(o);
        let done = questLog().checked.includes(o.id);
        let why = o.maps.map(mapName).filter(Boolean).join(' · ') || 'Без привязки к карте';
        return (
          '<div class="row ' +
          (done ? 'taken' : '') +
          '" data-a="check:' +
          o.id +
          '">' +
          tick(done) +
          '<div class="grow"><b>' +
          esc(o.text) +
          '</b><small>' +
          esc(why) +
          '</small><div class="actions">' +
          photoButton(o.id, true) +
          points
            .map((loc) =>
              btn(
                goalLink(q, o, loc),
                icon('focus', 15) +
                  (points.length > 1 ? 'На карте · ' + esc(mapName(loc)) : 'Показать цель'),
                'soft spaced',
              ),
            )
            .join('') +
          '</div></div></div>'
        );
      })
      .join('') +
    '</div>';
  return (
    nav +
    split(
      list
        .map(
          (x) =>
            '<div class="row ' +
            (x === q ? 'active' : '') +
            '" data-a="select:' +
            x.id +
            '"><div class="grow"><b>' +
            esc(x.name) +
            '</b><small>' +
            esc(x.trader) +
            ' · ур. ' +
            x.level +
            '</small></div>' +
            (status(x) === 'active' ? '<i class="led ok"></i>' : '') +
            icon('right', 15) +
            '</div>',
        )
        .join(''),
      detail,
    )
  );
}
function keyPage() {
  let list = roomList().filter((s) => match(s.key + s.name + s.extra));
  return (
    '<div class="toolbar">' +
    searchBox('Название ключа, комнаты или лута') +
    btn('prices', icon('refresh', 16) + 'Обновить цены', 'outlined') +
    '<span class="pill">' +
    list.length +
    ' дверей</span></div><div class="grid">' +
    (list
      .map(
        (s) =>
          '<div class="card">' +
          roomRow(s, s.i, true) +
          keyCard(s) +
          '<div class="actions">' +
          btn('inspect:' + s.i, icon('focus', 15) + 'На карте', 'outlined') +
          btn('room:' + s.i, roomActive(s.i) ? 'Убрать' : 'В маршрут', 'soft') +
          '</div></div>',
      )
      .join('') || '<p class="empty">Нет подходящих дверей на этой карте.</p>') +
    '</div>'
  );
}
let keepOnly = false;
function lootPage() {
  if (!market) return '<p class="empty">Загрузка каталога…</p>';
  const needs = keepIndex();
  const source = keepOnly ? Array.from(needs.keys(), (id) => market.by[id]) : market.items;
  const ids = source.filter(
    (x) => x && (!starred || S.stars.includes(x.id)) && match(x.name + x.short + x.slug),
  );
  let score = (x) =>
    (norm(x.short) === norm(term) ? 1e10 : 0) +
    (market.spots[x.id]?.[m.id] ? 1e8 : 0) +
    quote(x)[0] / x.slots;
  if (!keepOnly) ids.sort((a, b) => score(b) - score(a));
  let item = ids.find((x) => x.id === selected) || ids[0];
  let nav =
    '<div class="toolbar">' +
    searchBox('Поиск по названию или сокращению') +
    btn('keepOnly', 'Не продавай', keepOnly ? 'active' : 'outlined') +
    btn('starred', icon('star', 16) + 'Избранное', starred ? 'active' : 'outlined') +
    btn('prices', icon('refresh', 16) + 'Обновить', 'outlined') +
    '</div>';
  if (!item)
    return (
      nav + '<div class="empty">Предметов нет. Измените запрос или отключите фильтры.</div>'
    );
  let q = quote(item),
    spots = market.spots[item.id] || {};
  const reasons = keepReasons(item.id, needs);
  let detail =
    '<div class="card"><div class="between"><span class="pill green">' +
    esc(item.short) +
    '</span>' +
    ib('star:' + item.id, 'star', 'Избранное', S.stars.includes(item.id) ? 'active' : 'soft') +
    '</div><h2 class="spaced">' +
    esc(item.name) +
    '</h2>' +
    cap('Барахолка · PvP') +
    '<h1 class="accent">' +
    money(q[0]) +
    '</h1><p>' +
    money(q[0] / item.slots) +
    ' за ячейку · ' +
    item.slots +
    ' яч.</p><small>Средняя за сутки · ' +
    money(q[2]) +
    '<br>Сканирование · ' +
    (q[1] ? new Date(q[1]).toLocaleString('ru') : 'нет данных') +
    (Date.now() - Date.parse(q[1]) > 86400000 ? ' · старше суток' : '') +
    '</small></div>' +
    (reasons.length
      ? '<div class="card keepCard"><h3 class="accent">Не продавай · ' +
        characters[S.character] + '</h3>' +
        reasons.map((reason) => '<div>' + esc(reason) + '</div>').join('') +
        '<small>Сверьте с уровнем убежища. Для выбранных покупок указан остаток.</small></div>'
      : '') +
    cap('Возможные места появления') +
    '<div class="list">' +
    (Object.keys(spots)
      .filter(mapName)
      .sort((a, b) => spots[b].length - spots[a].length)
      .map(
        (k) =>
          '<div class="row" data-a="find:' +
          item.id +
          ',' +
          k +
          '">' +
          icon('pin', 16) +
          '<b class="grow">' +
          mapName(k) +
          '</b><small>' +
          spots[k].length +
          ' точек</small>' +
          icon('right', 14) +
          '</div>',
      )
      .join('') ||
      '<p class="empty">Нет координат свободного лута. Предмет может встречаться в контейнерах.</p>') +
    '</div>';
  return (
    nav +
    split(
      ids
        .slice(0, 200)
        .map(
          (x) =>
            '<div class="row ' +
            (x === item ? 'active' : '') +
            '" data-a="select:' +
            x.id +
            '">' +
            ib('star:' + x.id, 'star', 'Избранное', S.stars.includes(x.id) ? 'active' : '') +
            '<div class="grow"><b>' +
            esc(x.name) +
            '</b><small>' +
            esc(x.short) +
            ' · ' +
            money(quote(x)[0]) +
            (needs.has(x.id) ? ' · <b class="accent">Не продавай</b>' : '') +
            '</small></div></div>',
        )
        .join('') +
        (ids.length > 200
          ? '<p class="empty">Первые 200 из ' + ids.length + '. Уточните запрос.</p>'
          : ''),
      detail,
    )
  );
}
function projectPage() {
  if (!market) return '<p class="empty">Загрузка…</p>';
  const nav =
    '<div class="toolbar">' +
    tabs(
      'projectTab',
      { H: 'Убежище', Q: 'Будущие задания', buy: 'Покупки · ' + S.projects.length },
      projectTab,
    ) +
    searchBox('Фильтр по названию') +
    '</div>';
  const val = (p) => (p.options.includes(S.choices[p.id]) ? S.choices[p.id] : p.options[0]);
  if (projectTab === 'buy') {
    let needs = {},
      total = 0;
    for (let id of S.projects)
      for (let p of market.projects[id]?.parts || []) {
        let item = market.by[val(p)];
        if (!item) continue;
        let key = item.id + '-' + Number(p.fir);
        let x = (needs[key] ??= { key, item, qty: 0, fir: p.fir, from: [] });
        x.qty += p.qty;
        x.from.push(market.projects[id].name);
      }
    let rows = Object.values(needs)
      .map((x) => {
        let have = Math.min(S.have[x.key] || 0, x.qty),
          left = x.qty - have;
        total += Math.max(0, quote(x.item)[0]) * left;
        if (!match(x.item.name)) return '';
        return (
          '<div class="row"><div class="grow"><b>' +
          esc(x.item.name) +
          '</b>' +
          (x.fir ? ' <span class="pill green">Из рейда</span>' : '') +
          '<small>' +
          esc(x.from.join(', ')) +
          '</small></div><input type="number" min="0" max="' +
          x.qty +
          '" value="' +
          have +
          '" data-have="' +
          x.key +
          '" style="width:105px"> / ' +
          x.qty +
          ib('have:' + x.key + ',' + x.qty, 'check', 'Собрано') +
          '</div>'
        );
      })
      .join('');
    return (
      nav +
      '<h3 class="spaced">Оценка остатка · ' +
      money(total) +
      '</h3><div class="scroll"><div class="list">' +
      (rows || '<p class="empty">Добавьте уровень убежища или задание из соседних вкладок.</p>') +
      '</div></div>'
    );
  }
  let projects = Object.values(market.projects)
    .filter((p) => p.kind === projectTab && match(p.name))
    .sort((a, b) => a.name.localeCompare(b.name, 'ru') || a.level - b.level);
  let p = projects.find((p) => p.id === selected) || projects[0];
  if (!p) return nav + 'Нет совпадений';
  return (
    nav +
    split(
      projects
        .map(
          (x) =>
            '<div class="row ' +
            (x === p ? 'active' : '') +
            '" data-a="select:' +
            x.id +
            '"><b class="grow">' +
            esc(x.name) +
            '</b><small>ур. ' +
            x.level +
            '</small>' +
            ib(
              'project:' + x.id,
              S.projects.includes(x.id) ? 'check' : 'plus',
              'Список покупок',
              S.projects.includes(x.id) ? 'active' : 'soft',
            ) +
            '</div>',
        )
        .join(''),
      '<div class="card"><h2>' +
        esc(p.name) +
        ' · ' +
        p.level +
        '</h2>' +
        btn(
          'project:' + p.id,
          S.projects.includes(p.id) ? 'Убрать из покупок' : 'Добавить в покупки',
          'primary spaced',
        ) +
        p.parts
          .map(
            (part) =>
              '<div class="row"><span class="pill">' +
              part.qty +
              '×</span><div class="grow">' +
              (part.options.length === 1
                ? esc(market.by[part.options[0]]?.name)
                : '<select data-part="' +
                  part.id +
                  '">' +
                  part.options.map((id) => opt(id, market.by[id]?.name, val(part) === id)).join('') +
                  '</select>') +
              '<small>' +
              (part.fir ? 'Найти в рейде · ' : '') +
              money(quote(market.by[val(part)])[0]) +
              '</small></div></div>',
          )
          .join('') +
        '</div>',
    )
  );
}
function historyPage() {
  groups = [];
  for (let s of historyShots) {
    let last = groups.at(-1);
    if (!last || s.t - last.at(-1).t > 45 * 60 * 1000) groups.push([s]);
    else last.push(s);
  }
  groups.reverse();
  let group = groups[groupIndex] || groups[0] || [];
  return (
    '<div class="toolbar">' +
    btn('folder', icon('folder') + 'Папка снимков', 'outlined') +
    btn('archive', 'Убрать снимки…', 'outlined warn') +
    '</div><small>' +
    esc(W.dir) +
    '</small><br>' +
    split(
      groups
        .map(
          (s, i) =>
            '<div class="row ' +
            (group === s ? 'active' : '') +
            '" data-a="history:' +
            i +
            '">' +
            icon('replay') +
            '<div class="grow">' +
            new Date(s[0].t).toLocaleString('ru') +
            '<small>Снимков · ' +
            s.length +
            '</small></div></div>',
        )
        .join(''),
      '<div class="card"><h2>Повтор пути</h2><p>Снимки разделены по паузам от 45 минут. Откройте локацию рейда на карте перед просмотром.</p>' +
        (group.length
          ? btn('replay', icon('play') + 'Показать путь', 'primary')
          : '<small>Нет распознанных снимков EFT.</small>') +
        '</div>' +
        group
          .map(
            (f, i) =>
              '<div class="row" data-a="replay:' +
              i +
              '">' +
              icon('camera') +
              '<span class="grow">' +
              new Date(f.t).toLocaleTimeString('ru') +
              '</span><span class="mono">X ' +
              f.p[0].toFixed(1) +
              '　Z ' +
              f.p[1].toFixed(1) +
              '</span></div>',
          )
          .join(''),
    )
  );
}

function updateCard() {
  const { current, auto, state, message, portable } = updates;
  const busy = state === 'checking' || state === 'downloading';
  const status = {
    idle: auto ? 'Ожидание проверки' : 'Автообновление выключено',
    checking: 'Проверяю выпуски на GitHub…',
    downloading: 'Скачиваю и проверяю версию ' + message + '…',
    current: 'Установлена последняя версия',
    ready: 'Версия ' + message + ' готова к установке',
    error: message,
  }[state];
  return (
    '<div class="between"><h3>Обновления</h3><span class="pill">' +
    (portable ? 'Portable' : 'Windows') +
    ' · ' +
    esc(current) +
    '</span></div>' +
    '<button class="pref wide" data-a="autoUpdate" role="switch" aria-checked="' +
    auto +
    '">Автообновление' +
    tick(auto) +
    '</button>' +
    '<small>' +
    (auto
      ? 'Проверка при запуске и каждые 6 часов. Установка при выходе, в том числе из трея. Сворачивание не прерывает рейд.'
      : 'Проверка и загрузка по кнопке. Установка только с вашего подтверждения.') +
    '</small><p role="status" class="update-status ' +
    state +
    '">' +
    esc(status) +
    '</p>' +
    (busy
      ? ''
      : state === 'ready'
        ? btn('installUpdate', icon('refresh', 16) + 'Обновить и перезапустить', 'primary')
        : btn('checkUpdate', icon('refresh', 16) + 'Проверить обновления', 'outlined'))
  );
}
function shotCard() {
  const { enabled, key, seconds } = W.shots || { enabled: false, key: 'Mouse4', seconds: 15 };
  const buttons = (W.shotButtons || [])
    .map((name) => {
      const taken = W.keys?.includes(name);
      return (
        '<option value="' +
        esc(name) +
        '"' +
        (name === key ? ' selected' : '') +
        (taken ? ' disabled' : '') +
        '>' +
        esc(name) +
        (taken ? ' · занята' : '') +
        '</option>'
      );
    })
    .join('');
  return (
    '<div class="card" id="shots"><div class="between"><h3>Автоскрин</h3>' +
    '<button data-a="toggleShots" role="switch" aria-checked="' +
    enabled +
    '" class="' +
    (enabled ? 'active' : 'soft') +
    '">' +
    icon('camera', 16) +
    (enabled ? 'Включён' : 'Выключен') +
    '</button></div><p>Выберите ту же кнопку, что и для снимков в EFT. Азимут нажимает её только в активном окне игры.</p>' +
    '<div class="shot-fields"><label>Кнопка в EFT<select id="shotKey">' +
    buttons +
    '</select></label>' +
    '<label>Интервал<select id="shotSeconds">' +
    (W.shotIntervals || []).map((n) => opt(n, n + ' с', n === seconds)).join('') +
    '</select></label></div><small id="shotStatus" class="spaced ' +
    (shotWarnings[W.shotState] ? 'warn' : '') +
    '">' +
    esc(shotStatus()) +
    '</small></div>'
  );
}
function preferences() {
  let cfg = W.config || {},
    keys = [
      'Сквозные клики',
      'Миникарта',
      'Окно плана',
      'Задания',
      'К отряду',
      'Линия маршрута',
      'Тайники',
      'Поиск лута',
      'Автоскрин вкл. / выкл.',
      'Быстрый обзор · удерживать',
      'Сканер · последний PNG',
    ];
  const range = (k, t, from, to, n, suffix) =>
    '<label class="pref">' +
    t +
    ' <input type="range" id="' +
    k +
    '" min="' +
    from +
    '" max="' +
    to +
    '" value="' +
    (cfg[k] || n) +
    '"><b>' +
    (cfg[k] || n) +
    suffix +
    '</b></label>';
  return (
    '<div class="grid spaced"><div><div class="card"><h3>Миникарта</h3><p>Миникарта остаётся поверх игры. Большое окно можно перенести на второй монитор.</p>' +
    range('size', 'Размер', 260, 800, 380, ' px') +
    range('alpha', 'Видимость', 25, 100, 97, '%') +
    tabs('shape', { square: 'Квадрат', round: 'Круг', tactical: 'Сетка' }, S.shape || 'square') +
    '<button class="pref wide" data-a="playerHalo" role="switch" aria-checked="' +
    S.playerHalo +
    '">Ореол моей метки' +
    tick(S.playerHalo) +
    '</button>' +
    '<div class="pref">Пропускать клики в игре' +
    btn('auto', tick(cfg.auto), 'square') +
    '</div><div class="pref">Пропускать всегда' +
    btn('pass', tick(W.pass), 'square') +
    '</div>' +
    btn('mini', miniOpen ? 'Скрыть миникарту' : 'Показать миникарту', 'primary wide') +
    '</div>' +
    shotCard() +
    '<div class="card"><h3>Начало рейда</h3>' +
    btn('raidConfig:toggle', 'Распознавать по журналу EFT' + tick(cfg.detectRaid !== false), 'pref wide') +
    '<small>При старте рейда Азимут выберет карту, сбросит путь и посещения. Задания сохранятся.</small>' +
    btn('autoTimer', 'Запускать таймер по локации' + tick(S.autoTimer), 'pref wide') +
    '<small>' + (cfg.detectRaid === false ? 'Для автозапуска включите распознавание рейда.' :
      'Время примерное. Нажмите на таймер, чтобы сверить его с игрой.') + '</small>' +
    '<p class="logPath">' + (W.logsFound ? esc(W.logs) : 'Укажите папку Logs установленной игры') + '</p>' +
    '<div class="actions">' + btn('raidConfig:folder', 'Выбрать Logs', 'outlined') +
    (cfg.logs ? btn('raidConfig:auto', 'Найти автоматически', 'soft') : '') +
    '</div>' + btn('nearPhotos', 'Кнопка фото в радиусе 35 м' + tick(S.nearPhotos), 'pref wide spaced') +
    '<small>Фото загружаются с Tarkov.help только по нажатию.</small></div>' +
    '<div class="card"><h3>Снимки EFT</h3><p>' +
    esc(W.dir) +
    '</p><div class="actions">' +
    btn('folder', 'Сменить папку', 'outlined') +
    btn('archive', 'Убрать все…', 'outlined warn') +
    '</div><small class="spaced">Распознаются PNG с координатами в имени. Снимки перемещаются в подпапку «Корзина Азимута».</small></div><div class="card"><h3>Перенос прогресса</h3><p>Добавить задания и отметки из установленного Азимута 1.2.0.</p>' +
    btn('import', 'Импорт в профиль «' + characters[S.character] + '»', 'outlined') +
    '</div></div>' +
    '<div><div class="card" id="updates">' +
    updateCard() +
    '</div>' +
    '<div class="card"><h3>Отряд</h3><p>IPv4 напарников через запятую. Обмен по UDP 42951 без шифрования. Используйте доверенную сеть или VPN.</p><input type="text" id="peers" placeholder="192.168.1.12, 192.168.1.18" value="' +
    esc(cfg.peers) +
    '">' +
    btn('savePeers', 'Применить', 'outlined spaced') +
    squadControls() +
    '<div id="roster">' +
    roster() +
    '</div></div>' +
    '<div class="card"><h3>Горячие клавиши</h3><small>F1–F11 или Ctrl / Alt с буквой или цифрой. Delete снимает назначение.</small>' +
    keys
      .map(
        (k, i) =>
          '<div class="pref">' +
          k +
          btn('capture:' + i, keyCapture === i ? 'Нажмите…' : esc(W.keys?.[i] || '—'), 'soft') +
          '</div>',
      )
      .join('') +
    '</div>' +
    btn('quit', 'Выйти из Азимута', 'outlined wide') +
    '</div></div>'
  );
}
function roster() {
  return members
    .map(
      (p) =>
        '<div class="row"><i class="led ' +
        (p.online ? 'ok' : '') +
        '"></i><b>#' +
        p.id +
        ' ' +
        esc(p.ip) +
        '</b><small>' +
        esc(p.online ? mapName(p.map) || 'В сети' : 'Нет связи') +
        (p.online && p.goals?.length ? ' · Целей ' + p.goals.length : '') +
        '</small></div>',
    )
    .join('');
}
function renderPeers() {
  if ($('#roster')) $('#roster').innerHTML = roster();
}
function pageAction(k, v) {
  let [a, b] = v.split(',');
  switch (k) {
    case 'shotSettings':
      openPage('gear');
      $('#shots').scrollIntoView({ block: 'start' });
      return;
    case 'toggleShots':
      send('toggleShots');
      return;
    case 'updates':
      openPage('gear');
      $('#updates').scrollIntoView({ block: 'nearest' });
      return;
    case 'autoUpdate':
      send('autoUpdate', { enabled: !updates.auto });
      return;
    case 'checkUpdate':
      send('checkUpdate');
      return;
    case 'installUpdate':
      if (
        updates.state === 'ready' &&
        confirm(
          'Установить версию ' +
            updates.message +
            ' и перезапустить Азимут? Текущий путь рейда сбросится.',
        )
      )
        send('installUpdate');
      return;
    case 'import':
      if (
        confirm(
          'Добавить задания из Азимута 1.2.0 в профиль «' + characters[S.character] + '»? Выполненные задания получат приоритет. Исходный профиль не изменится.',
        )
      )
        send('import', { character: S.character });
      return;
    case 'character':
      if (!Object.hasOwn(characters, v) || S.character === v) return;
      S.character = v;
      selected = term = trader = '';
      mode = 'all';
      near = rest = false;
      plan = {};
      redraw();
      update();
      renderPage();
      for (const el of document.querySelectorAll('#left, #detail')) el.scrollTop = 0;
      return;
    case 'select':
      selected = v;
      renderPage();
      $('#detail').scrollTop = 0;
      return;
    case 'mode':
      mode = v;
      selected = '';
      break;
    case 'near':
      near = !near;
      break;
    case 'track':
      toggle(questLog().active, v);
      update();
      break;
    case 'finish':
      questLog().active = questLog().active.filter((id) => id !== v);
      if (!questLog().done.includes(v)) questLog().done.push(v);
      update();
      toast('Задание перенесено в «Выполнено»');
      break;
    case 'restore':
      questLog().done = questLog().done.filter((id) => id !== v);
      if (!questLog().active.includes(v)) questLog().active.push(v);
      mode = 'active';
      selected = v;
      update();
      break;
    case 'starred':
      starred = !starred;
      break;
    case 'keepOnly':
      keepOnly = !keepOnly;
      selected = '';
      break;
    case 'resetKey':
      keyDrafts.delete(v);
      break;
    case 'star':
      toggle(S.stars, v);
      save();
      redraw();
      break;
    case 'find':
      switchMap(b);
      if (m.id === b) {
        selectedItem = a;
        lootIndex = 0;
        focus(market.spots[a][b][0], 2.35);
        redraw();
      }
      return;
    case 'projectTab':
      projectTab = v;
      term = '';
      selected = '';
      break;
    case 'project':
      toggle(S.projects, v);
      save();
      if (S.layers.includes('needed')) redraw();
      break;
    case 'have':
      S.have[a] = Number(b);
      save();
      if (S.layers.includes('needed')) redraw();
      break;
    case 'history':
      groupIndex = +v;
      break;
    case 'replay': {
      stopReplay();
      track = groups[groupIndex] || groups[0];
      frame = +v || 0;
      replaying = true;
      openPage('map');
      resetView();
      redraw();
      return;
    }
    case 'playerHalo':
      S.playerHalo = !S.playerHalo;
      save();
      redraw();
      break;
    case 'shape':
      S.shape = v;
      save();
      redraw();
      break;
    case 'capture':
      keyCapture = +v;
      break;
    case 'raidConfig':
      send('raidConfig', {action: v});
      return;
    case 'autoTimer':
    case 'nearPhotos':
      S[k] = !S[k];
      save();
      redraw();
      break;
    case 'auto':
      send('config', { auto: !W.config?.auto });
      return;
    case 'savePeers':
      delete S.shareWith;
      delete S.seasonal.shareWith;
      update();
      send('squad', { value: $('#peers').value.trim() });
      return;
    case 'shareGoals':
      if (!sharing() && (!W.config?.peers || $('#peers').value.trim() !== W.config.peers)) {
        toast('Сначала примените адреса напарников');
        return;
      }
      questLog().shareWith = sharing() ? '' : W.config.peers;
      update();
      break;
    case 'includeSquad':
      S.includeSquad = !S.includeSquad;
      update();
      break;
    default:
      return;
  }
  renderPage();
}
document.addEventListener(
  'keydown',
  (e) => {
    if (keyCapture < 0) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (['Control', 'Alt', 'Shift'].includes(e.key)) return;
    if (e.key === 'Escape') {
      keyCapture = -1;
      renderPage();
      return;
    }
    let vk = e.key.toUpperCase();
    if (
      vk !== 'DELETE' &&
      !/^F([1-9]|10|11)$/.test(vk) &&
      !((e.ctrlKey || e.altKey) && /^(Key[A-Z]|Digit[0-9])$/.test(e.code))
    ) {
      toast('Выберите функциональную клавишу или сочетание');
      return;
    }
    if (e.code.startsWith('Key') || e.code.startsWith('Digit')) vk = e.code.slice(-1);
    let keys = Array.from({ length: 11 }, (_, i) => W.config?.keys?.[i] ?? W.keys?.[i] ?? '');
    let text =
      vk === 'DELETE'
        ? ''
        : (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + vk;
    if (text && W.shots?.enabled && text === W.shots.key) {
      toast('Кнопка уже используется для снимков EFT');
      return;
    }
    if (text && keys.some((s, i) => i !== keyCapture && s === text)) {
      toast('Уже назначено другому действию');
      return;
    }
    keys[keyCapture] = text;
    keyCapture = -1;
    send('keys', { value: keys });
  },
  true,
);
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.id === 'playerOffset') {
    el.nextElementSibling.textContent = el.value + '%';
    previewOffset(el.valueAsNumber);
    if (miniOpen) send('playerOffset', { value: S.playerOffset });
  }
  if (el.id === 'query') {
    term = el.value;
    selected = '';
    renderPage();
    if ($('#left')) $('#left').scrollTop = 0;
  }
  if (el.id === 'frame') {
    frame = Number(el.value);
    fitTeam();
    header();
    draw();
  }
  if (['size', 'alpha'].includes(el.id))
    el.nextElementSibling.textContent = el.value + (el.id === 'size' ? ' px' : '%');
});
document.addEventListener('change', (e) => {
  const el = e.target;
  if (el.id === 'playerOffset') {
    save();
    redraw();
  }
  if (el.id === 'shotKey' || el.id === 'shotSeconds') {
    send('shots', {
      value: {
        enabled: W.shots.enabled,
        key: $('#shotKey').value,
        seconds: Number($('#shotSeconds').value),
      },
    });
  }
  if (el.id === 'trader') {
    trader = el.value;
    renderPage();
  }
  if (el.id === 'exit') {
    S.exit = el.value;
    update();
  }
  if (el.id === 'pace' || el.id === 'reserve') {
    S[el.id] = Number(el.value);
    save();
    redraw();
  }
  if (el.dataset.part) {
    S.choices[el.dataset.part] = el.value;
    save();
    if (S.layers.includes('needed')) redraw();
    renderPage();
  }
  if (el.dataset.have) {
    S.have[el.dataset.have] = Math.max(0, Math.min(+el.max, Math.floor(+el.value)));
    save();
    if (S.layers.includes('needed')) redraw();
    renderPage();
  }
  if (el.id === 'size' || el.id === 'alpha') send('config', { [el.id]: Number(el.value) });
});
