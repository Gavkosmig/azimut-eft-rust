'use strict';

// Each state remembers the current map and which requested stops remain.
// Revisiting a junction is necessary for branches such as Ground Zero.
function mapRoute(start, stops) {
  const names = new Map(cat.maps.map(loc => [loc.name, loc.id]));
  const wanted = [...new Set(stops)].filter(id => id !== start);
  const links = new Map(cat.maps.map(loc => [loc.id, (transits[loc.id] || [])
    .map(([, ,name]) => names.get(name)).filter(Boolean)]));
  const queue = [{path:[start], left:(1 << wanted.length)-1}];
  const seen = new Set();
  for (const {path,left} of queue) {
    if (!left) return path;
    for (const id of links.get(path.at(-1)) || []) {
      const i = wanted.indexOf(id);
      const next = i < 0 ? left : left & ~(1 << i);
      const key = id + '/' + next;
      if (seen.has(key)) continue;
      seen.add(key);
      queue.push({path:[...path,id],left:next});
    }
  }
  return null;
}

function myObjectives() {
  const log = questLog();
  return cat.quests.filter(q => log.active.includes(q.id) && !log.done.includes(q.id))
    .flatMap(q => q.goals.filter(o => !log.checked.includes(o.id)).map(o => o.id));
}

function squadObjectives() {
  const shared = new Map();
  if (!S.includeSquad || !members.some(p => p.online && p.goals?.length)) return shared;
  const known = new Set(cat.quests.flatMap(q => q.goals.map(o => o.id)));
  for (const p of members) {
    if (!p.online) continue;
    for (const id of new Set(p.goals)) {
      if (!known.has(id)) continue;
      if (!shared.has(id)) shared.set(id, []);
      shared.get(id).push('#' + p.id);
    }
  }
  return shared;
}

function sharing() {
  return !!W.config?.peers && questLog().shareWith === W.config.peers;
}

function squadControls() {
  return btn('shareGoals', tick(sharing()) + 'Делиться целями · ' + characters[S.character], 'wide spaced') +
    '<small>Отправляются незакрытые этапы активных заданий всем сохранённым адресам. До 32 заданий и 128 этапов.</small>' +
    btn('includeSquad', tick(S.includeSquad) + 'Цели отряда в маршруте', 'wide spaced') +
    '<small>Общие остановки помечены номерами напарников. Личный журнал меняете только вы.</small>';
}

function squadList() {
  const shared = squadObjectives();
  if (!shared.size) return '';
  let html = cap('Отряд · ' + shared.size);
  for (const q of cat.quests) {
    const goals = q.goals.filter(o => shared.has(o.id));
    if (!goals.length) continue;
    html += '<div class="list">' + goals.map(o => {
      const link = goalLink(q,o);
      return '<div class="row"><div class="grow"><b>' + esc(q.name) +
        '</b><small class="accent">' + shared.get(o.id).join(' · ') + ' ' +
        esc(o.maps.map(mapName).filter(Boolean).join(' · ')) +
        '</small><small>' + esc(o.text) + '</small></div>' +
        (link ? ib(link,'focus','Показать на карте') : '') + '</div>';
    }).join('') + '</div>';
  }
  return html;
}

function nextTransit() {
  const trip = questLog().trip;
  if (trip?.[0] !== m.id || !trip[1]) return null;
  const name = mapName(trip[1]);
  const gate = transits[m.id]?.find(t => t[2] === name);
  return gate ? {name, p:gate.slice(0,2)} : null;
}

function advanceTrip(id) {
  const log = questLog();
  if (log.trip?.[1] !== id || log.trip[0] !== S.map) return;
  log.trip = log.trip.length > 2 ? log.trip.slice(1) : [];
}

function tripButton() {
  const trip = questLog().trip;
  const next = nextTransit();
  const label = next ? 'Далее · ' + next.name : trip?.length ? 'Маршрут приостановлен' : 'Через несколько карт';
  return btn('trip:open',icon('route',16) + esc(label) + icon('right',14),
    'wide spaced ' + (next ? 'active' : 'outlined'));
}

let tripPicks = [];
function tripMenu(action, id) {
  const log = questLog();
  const active = new Set([...myObjectives(), ...squadObjectives().keys()]);
  const counts = new Map();
  for (const q of cat.quests) {
    for (const o of q.goals) {
      if (!active.has(o.id)) continue;
      const ids = [...new Set([...o.maps, ...Object.keys(o.points || {})])].filter(mapName);
      if (ids.length !== 1) continue;
      counts.set(ids[0],(counts.get(ids[0]) || 0)+1);
    }
  }
  if (action === 'open') {
    tripPicks = [...new Set(log.trip?.length ? log.trip.slice(1) : counts.keys())]
      .filter(x => x !== m.id && mapName(x));
  }
  if (action === 'pick' && mapName(id) && id !== m.id) toggle(tripPicks,id);
  if (action === 'suggest') tripPicks = [...counts.keys()].filter(x => x !== m.id);
  if (action === 'clear') tripPicks = [];
  const path = mapRoute(m.id,tripPicks);
  if (action === 'stop' || (action === 'apply' && path?.length > 1)) {
    log.trip = action === 'stop' ? [] : path;
    if (log.trip.length) {
      for (const layer of ['route','transit']) if (!S.layers.includes(layer)) S.layers.push(layer);
      S.exit = '';
    }
    popup();
    update();
    return;
  }
  const scroll = $('#float').scrollTop;
  popup('<div class="between"><h3>Маршрут по картам</h3>' + ib('dismiss','close','Закрыть') + '</div>' +
    '<p class="tripPath">' + (path ? path.map(x => esc(mapName(x))).join(' → ') : 'Нет цепочки переходов для всех выбранных карт') + '</p>' +
    '<div class="hint">На промежуточных картах путь ведёт к переходу вместо выхода. Сверяйте его доступность в игре.</div>' +
    (path?.length > 1 ? btn('trip:apply','Проложить · переходов ' + (path.length-1),'primary wide spaced') : '') +
    '<div class="actions spaced">' + btn('trip:suggest','По заданиям','soft') + btn('trip:clear','Очистить','soft') + '</div>' +
    '<div class="tripStops">' +
    cat.maps.filter(loc => loc.id !== m.id).map(loc =>
      btn('trip:pick:' + loc.id, tick(tripPicks.includes(loc.id)) + esc(loc.name) +
        (counts.has(loc.id) ? '<small class="accent">Целей · ' + counts.get(loc.id) + '</small>' : ''),'wide')).join('') +
    '</div><div class="hint">Подбор учитывает этапы, привязанные к одной карте. Порядок выбирается по числу переходов.</div>' +
    (log.trip?.length ? btn('trip:stop','Завершить маршрут по картам','wide warn spaced') : ''),true);
  if (action !== 'open') $('#float').scrollTop = scroll;
}
