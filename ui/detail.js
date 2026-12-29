'use strict';
// World X/Z from the bundled rooms, objectives and extracts. Local names are
// shown only once there is enough room to distinguish nearby buildings.
const buildings = {
  customs: [
    [181,165,'Общежития'],[-205,-110,'Большая красная'],[200,-146,'Крепость'],
    [415,36,'Новая АЗС'],[566,-55,'Склад USEC'],[310,-174,'Старая АЗС'],
    [230,148,'Двухэтажка',1],[341,-26,'Склад 4',1],[-300,-222,'Трейлерный парк',1],
    [96,-58,'Котельная',1],[578,4,'Военный КПП',1],
  ],
  'streets-of-tarkov': [
    [237,394,'Конкордия'],[-67,58,'Отель Pinewood'],[63,301,'Автосалон'],
    [115,-30,'ЖК Cardinal'],[-131,274,'Заброшенный завод'],[186,114,'Академия МВД'],
    [107,228,'Чеканная, 15',1],[68,232,'Тарбанк',1],[-24,-62,'Белуга',1],
    [50,-65,'TerraGroup',1],[50,148,'Приморский',1],[104,129,'Змейский',1],
    [55,333,'Аспект',1],[-178,230,'Финучреждение',1],
  ],
  'ground-zero': [
    [-19,52,'TerraGroup'],[58,172,'Unity Credit'],[156,-84,'Пункт МЧС'],
    [101,276,'АГС'],[120,149,'Ресторан Horse',1],[107,51,'Паркинг',1],
    [-21,-25,'Парковка TG',1],[56,131,'Утёс',1],
  ],
  shoreline: [
    [-252,-90,'Санаторий',0,0],[103,103,'Коттеджи'],[-220,189,'ГЭС'],[-312,490,'Пирс'],
    [-185,-84,'Западное крыло',1],[-325,-84,'Восточное крыло',1],
    [-252,-143,'Администрация',1],
  ],
  interchange: [
    [-8,-45,'ТЦ УЛЬТРА',0,0],[-222,-271,'Подстанция'],[82,110,'OLI'],
    [-9,-34,'KIBA',1],[24,-111,'Медцентр МЧС',1],[68,41,'Медсклад',1],
    [68,-255,'НекрусФарм',1],[-51,46,'Убежище 11SR',1],
  ],
  woods: [
    [-6,-75,'Лесопилка'],[-518,-182,'Старая лесопилка'],[448,71,'ЗБ-014'],
    [-387,22,'ЗБ-016'],[-655,183,'Старый дом'],[-513,-388,'Убежище Шатуна',1],
  ],
  factory: [
    [27,38,'Офисы'],[-22,46,'Склад TerraGroup'],[-18,-57,'Медпалатка'],
    [66,-29,'Подвалы'],[58,61,'Ворота 3',1],[-63,56,'Ворота 0',1],[-5,19,'Цистерна',1],
  ],
  lighthouse: [
    [334,519,'Маяк'],[-65,-640,'Водоочистная станция'],[-110,-14,'Коттедж USEC'],
    [-147,-243,'Дом на холме'],[-177,-654,'Казармы USEC',1],[-169,-497,'Мастерская',1],
    [33,-636,'Операционная',1],[355,549,'РЛС',1],[-59,-293,'Магазин',1],
  ],
  reserve: [
    [-9,180,'РЛС'],[-155,63,'Чёрная пешка'],[79,-117,'Продсклад'],[193,-211,'ЖД склады'],
    [-111,38,'Подземный штаб',1],[-107,78,'Белая пешка',1],[101,44,'Склад РБ-СТ',1],
  ],
  terminal: [[-259,341,'Пирс'],[69,-156,'Black Division']],
};

function detailLevel(a) {
  if (!S.dynamicDetail) return 2;
  const span = Math.min(a.W || 600, a.H || 600) / a.k;
  return span > 450 ? 0 : span > 175 ? 1 : 2;
}
function drawNames(a, detail) {
  const zones = zoneLabels(a, detail);
  const gates = S.layers.includes('transit') && transits[m.id];
  if (!S.landmarks && !zones.length && !gates) return;
  const small = mini && !overview;
  const occupied = [];
  for (const r of hudBounds()) {
    occupied.push([(r.left+r.right)/2,(r.top+r.bottom)/2,(r.right-r.left)/2,(r.bottom-r.top)/2]);
  }
  for (const o of hits) occupied.push([o.x,o.y,13,13]);
  for (const f of [fix(), ...members.map(p => p.fix)]) {
    if (inMap(f?.p)) occupied.push([...screen(f.p,a),24,24]);
  }
  g.save();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const round = small && S.shape === 'round';
  if (gates) drawTransits(a, gates, occupied, round);
  const names = S.landmarks && buildings[m.id] || [];
  const rooms = [];
  if (S.landmarks && detail === 2) {
    for (const o of hits) {
      if (o.type !== 'lock' || o.cluster) continue;
      const number = o.text.match(/(?:номера|комнаты|кабинета) (\d{3})\b/i)?.[1];
      if (number) rooms.push([...o.p,number,2]);
    }
  }
  for (const [px,pz,name,min=0,max=2,zone] of [...zones,...rooms,...names]) {
    if (detail < min || detail > max) continue;
    const [x,y] = screen([px,pz],a);
    if (x < 0 || x > a.W || y < 0 || y > a.H) continue;
    const size = small ? 11 : min || zone ? 12 : 14;
    g.font = '650 ' + size + 'px Segoe UI';
    const w = g.measureText(name).width / 2 + 7, h = size / 2 + 4;
    for (const offset of zone ? [0] : [0,-30,30,-51,51]) {
      const t = y+offset;
      if (x<w+3 || x>a.W-w-3 || t<h+3 || t>a.H-h-3) continue;
      if (round && Math.hypot(Math.abs(x-a.W/2)+w,Math.abs(t-a.H/2)+h)>Math.min(a.W,a.H)/2) continue;
      if (occupied.some(([u,v,r,s]) => Math.abs(x-u)<w+r+3 && Math.abs(t-v)<h+s+2)) continue;
      occupied.push([x,t,w,h]);
      g.fillStyle = '#0c1415cf';
      g.beginPath();
      g.roundRect(x-w,t-h,w*2,h*2,5);
      g.fill();
      g.fillStyle = zone ? colors[zone] : min ? '#c1d5d4' : '#f3e8cc';
      g.fillText(name,x,t);
      break;
    }
  }
  g.restore();
}

// Links are explicit. Two locks with the same key can be in separate buildings.
function migrateRooms(profile, doors) {
  doors.forEach((s,i) => {
    if (s.kind !== 'legacy') return;
    const index = doors.findIndex(d => d.kind === 'lock' && d.p[0] === s.p[0] && d.p[1] === s.p[1]);
    if (index < 0) return;
    const old = 'interchange/' + i, key = 'interchange/' + index;
    for (const list of ['rooms','visited'])
      profile[list] = [...new Set(profile[list].map(id => id === old ? key : id))];
    if (old in profile.floorChoices) {
      profile.floorChoices[key] ??= profile.floorChoices[old];
      delete profile.floorChoices[old];
    }
  });
}
function roomActive(i) {
  const id = m.id + '/' + i;
  return S.rooms.includes(id) && !S.visited.includes(id);
}
function entranceGroup(key) {
  if (m.id === 'interchange' && key.includes('центра службы МЧС')) return 'Медцентр МЧС';
  if (m.id === 'customs' && key === 'Ключ от склада USEC') return 'Склад USEC';
  if (m.id === 'shoreline' && /номера (222|226) восточного крыла/.test(key)) return 'Общий балкон';
  if (m.id === 'streets-of-tarkov' && key.includes('директора ресторана "Белуга"')) return 'Белуга';
}
function doorTitle(o) {
  return o.name === 'Запертое помещение' ? o.text : o.name;
}
function doorDirection(o) {
  if (!floorImage || o.level == null) return '';
  const displayed = Math.max(0,levels.indexOf(floorImage.key));
  if (displayed === o.level) return '';
  return (o.level > displayed ? '↑ ' : '↓ ') + levelName(o.level);
}
function doorGroup(list) {
  popup('<h3>Двери рядом · ' + list.length + '</h3>' + list
    .sort((a,b) => (a.level ?? 9) - (b.level ?? 9))
    .map(o => btn('door:' + o.i,'<span>' + esc(doorTitle(o)) + '<small>' +
      (o.level == null ? '' : levelName(o.level) + ' · ') +
      (o.open ? 'Открыта' : 'Нужен ключ') + '</small></span>', 'wide doorRow')).join(''));
}
function doorCard(o) {
  const group = entranceGroup(o.text);
  const links = group ? visible.filter(v => v.type === 'lock' && v.i !== o.i && entranceGroup(v.text) === group) : [];
  const tagged = roomActive(o.i);
  const current = fix()?.p;
  const dist = inMap(current) ? Math.round(Math.hypot(o.p[0]-current[0],o.p[1]-current[1])) + ' м' : '';
  const info = [o.level != null ? levelName(o.level) : '', dist, o.open ? 'Отмечена открытой' : 'Под ключ'].filter(Boolean).join(' · ');
  const kiba = o.text.includes('Kiba Arms');
  popup('<div class="between"><div class="doorMeta" data-index="' + o.i + '">' + esc(info) + '</div>' +
    ib('dismiss','close','Закрыть') + '</div><h3>' + esc(doorTitle(o)) + '</h3>' +
    (doorTitle(o) !== o.text ? '<p class="doorKey">' + esc(o.text) + '</p>' : '') +
    (kiba ? '<p class="hint">Для входа нужны питание и оба ключа KIBA. Сначала наружная дверь, затем внутренняя.</p>' : '') +
    (o.extra ? '<p class="hint">' + esc(o.extra) + '</p>' : '') +
    btn('room:' + o.i, icon('route') + (tagged ? 'Убрать из маршрута' : 'В маршрут'), 'primary wide spaced') +
    btn('opened:' + o.i, tick(o.open) + 'Открыта в этом рейде', 'wide') +
    (links.length ? cap(group === 'Общий балкон' ? 'Другой вход через балкон' : 'Другие входы') +
      links.map(v => btn('door:' + v.i, '<span>' + esc(doorTitle(v)) +
        '<small>' + (v.open ? 'Открыта · ' : '') +
        Math.round(Math.hypot(o.p[0]-v.p[0],o.p[1]-v.p[1])) + ' м от двери · ' +
        (o.text === v.text ? 'тот же ключ' : esc(v.text)) + '</small></span>' + icon('right',14), 'wide doorRow')).join('') : ''));
  draw();
}
