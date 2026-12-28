// Reference photos from Tarkov.help. Keys follow the objective IDs in assets/quests.txt.
const photos = {
  // first-in-line
  '657315ddab5a49b71f098853:0': [
    ["punkt-MChS.webp","Пункт МЧС"],
  ],
  // shooting-cans
  '657315df034d76585f032e01:0': [
    ["phpwGULHJ.webp","Empire · вход"],
    ["phpsfBlXI.webp","Пулемёт «Утёс»"],
  ],
  '657315df034d76585f032e01:1': [
    ["php8KCRP7.webp","Capital Insight · вход"],
    ["phpVK4gcW.webp","Гранатомёт АГС"],
  ],
  // burning-rubber
  '657315e270bb0b8dba00cc48:0': [
    ["выход на машине.jpg","Машина у полицейского кордона"],
  ],
  // saving-the-mole
  '657315e4a6af4ab4b50f3459:0': [
    ["savingthemole3.jpg","Коридор к офису"],
    ["savingthemole4.jpg","Дверь офиса"],
  ],
  '657315e4a6af4ab4b50f3459:1': [
    ["phpHpdvnz.webp","TerraGroup · въезд на парковку"],
    ["phpsBADlp.webp","Группа USEC"],
  ],
  '657315e4a6af4ab4b50f3459:2': [
    ["phpVsnXi1.webp","Путь к лифтам"],
    ["phpabZrV0.webp","Лаборант с ключом"],
  ],
  '657315e4a6af4ab4b50f3459:3': [
    ["savingthemole4.jpg","Дверь офиса"],
    ["phpGLTnaj.webp","Диск на столе"],
  ],
  // luxurious-life
  '657315e1dccd301f1301416a:0': [
    ["phpzdcsqn.webp","Винный магазин"],
  ],
  '657315e1dccd301f1301416a:1': [
    ["phpD7bq9T.webp","Бутылка · вариант 1"],
    ["phpyHoFLI.webp","Бутылка · вариант 2"],
    ["phpKWtLMN.webp","Бутылка · вариант 3"],
    ["php7WSN4B.webp","Бутылка · вариант 4"],
    ["phpFBstav.webp","Бутылка · вариант 5"],
    ["phpltf4jf.webp","Бутылка · вариант 6"],
  ],
  // background-check
  '5936da9e86f7742d65037edf:0': [
    ["php3Zde1I.webp","Кабина бензовоза"],
    ["chasy-na-polu-mezhdu-pedalyami-i-sidenem.webp","Часы у педалей"],
    ["phpxxuuIa.webp","Общежитие · вход"],
    ["phpLGWB93.webp","Комната 205 · ключ в куртке"],
  ],
  // delivery-from-the-past
  '59674eb386f774539f14813a:0': [
    ["tamozhennyj-terminal.webp","Таможенный терминал"],
    ["vnutri-tamozhennogo-terminala.webp","Вход в офис"],
    ["phpyMHV2D.webp","Выбейте дверь"],
    ["zashhishhyonnyj-kejs-v-kabinete-direktora.webp","Кейс в кабинете директора"],
  ],
  '59674eb386f774539f14813a:1': [
    ["Vremyanka-v-3-m-czehu-2-go-etazha.webp","Завод · место закладки над цехом"],
  ],
  // bad-rep-evidence
  '5967530a86f77462ba22226b:0': [
    ["vremyanka-na-zavodskoj-zone-Tamozhni-1.webp","Времянка на промплощадке"],
    ["papka-0031.webp","Папка на столе"],
  ],
  // pharmacist
  '5969f9e986f7741dde183a50:0': [
    ["karbonovyj-kejs-na-sejfe-v-komnate-114.webp","Комната 114 · кейс на сейфе"],
  ],
  '5969f9e986f7741dde183a50:1': [
    ["klyuch-ot-komnaty-114-v-bagazhnike-mashiny.jpg","Ключ в багажнике"],
  ],
  '5969f9e986f7741dde183a50:2': [
    ["karbonovyj-kejs-na-sejfe-v-komnate-114.webp","Комната 114 · кейс на сейфе"],
  ],
  // the-extortionist
  '596b43fb86f77457ca186186:0': [
    ["vremyanka-mezhdu-prohodnoj-i-vodohranilishhem.jpg","Времянка у проходной"],
    ["Nuzhnaya-papka-pod-tryapkoj.jpg","Папка под тканью"],
  ],
  '596b43fb86f77457ca186186:1': [
    ["trup-za-garazhami-v-kustah.jpg","Кусты за гаражами"],
  ],
  '596b43fb86f77457ca186186:2': [
    ["vremyanka-mezhdu-prohodnoj-i-vodohranilishhem.jpg","Времянка у проходной"],
  ],
  // golden-swag
  '5979eee086f774311955e614:0': [
    ["4d30512d-9cbb-4bcf-971b-4c8e9982e92f.webp","Трёхэтажное общежитие"],
    ["78ab3896-121f-4927-99c8-06bbb8aefa67.webp","Лестница на третий этаж"],
    ["b6df9249-ef20-44b3-9db3-ef683c10ab29.webp","Направо по коридору"],
    ["0df34c64-e70d-4080-afe4-6341c3bf15f0.webp","Дверь 303"],
    ["8b18de12-8d74-4f44-b102-2c14139c4322.webp","Золотая зажигалка"],
  ],
  '5979eee086f774311955e614:2': [
    ["4d30512d-9cbb-4bcf-971b-4c8e9982e92f.webp","Трёхэтажное общежитие"],
    ["78ab3896-121f-4927-99c8-06bbb8aefa67.webp","Лестница на третий этаж"],
    ["b6df9249-ef20-44b3-9db3-ef683c10ab29.webp","Направо по коридору"],
    ["0df34c64-e70d-4080-afe4-6341c3bf15f0.webp","Дверь 303"],
  ],
  // chemical-part-1
  '5979f9ba86f7740f6c3fe9f2:0': [
    ["150c1e0b-0c0c-4f87-9345-88563ca73ff2.webp","Железнодорожный вагон"],
    ["papka-0013-na-tamozhne-v-vagone-za-derevyannym-yashhikom.jpg","Папка · за грузом"],
    ["phpLJ9oC9.webp","Под палетой"],
    ["phpMUHA1T.webp","Под ящиком"],
  ],
  '5979f9ba86f7740f6c3fe9f2:1': [
    ["150c1e0b-0c0c-4f87-9345-88563ca73ff2.webp","Железнодорожный вагон"],
  ],
  // chemical-part-2
  '597a0b2986f77426d66c0633:0': [
    ["00d3fb18-98cf-4a92-8da7-22e4be425316.webp","Общежитие · комната 220"],
    ["Flesh-nakopitel-Sliderkey.jpg","Флешка Sliderkey"],
    ["Zapechatannoe-pismo-mezhdu-papok-na-stellazhe.jpg","Письмо на стеллаже"],
  ],
  '597a0b2986f77426d66c0633:1': [
    ["00d3fb18-98cf-4a92-8da7-22e4be425316.webp","Общежитие · комната 220"],
    ["Flesh-nakopitel-Sliderkey.jpg","Флешка Sliderkey"],
    ["Zapechatannoe-pismo-mezhdu-papok-na-stellazhe.jpg","Письмо на стеллаже"],
  ],
  // chemical-part-3
  '597a0e5786f77426d66c0636:0': [
    ["phpd34g2X.webp","Центр комнаты · ориентир"],
    ["phpA69f3Z.webp","Центр комнаты · крупный план"],
    ["the-reagent-is-on-the-shelf-on-the-right-1725099039.webp","Полка справа"],
    ["phpFeMmxl.webp","Картотека слева"],
  ],
  // introduction
  '5d2495a886f77425cd51e403:0': [
    ["Mesto-stoyanki-Egerya-vozle-razbitogo-samolyota.jpg","Вышка у обломков самолёта"],
  ],
  '5d2495a886f77425cd51e403:1': [
    ["Mesto-stoyanki-Egerya-vozle-razbitogo-samolyota.jpg","Вышка у обломков самолёта"],
    ["Poslanie-ot-Egerya-pod-derevyannoj-vyshkoj.jpg","Записка под вышкой"],
  ],
  // search-mission
  '5fd9fad9c1ce6b1a3b486d00:0': [
    ["php3jRKqF.webp","Автоколонна"],
  ],
  '5fd9fad9c1ce6b1a3b486d00:1': [
    ["php27tHHn.webp","Лагерь USEC"],
  ],
  // health-care-privacy-part-2
  '5a68663e86f774501078f78a:0': [
    ["9d4aaccb-3e97-4bc2-bdec-d2d52353e6ae.webp","Западное крыло · вход"],
    ["e6272f19-0d51-4e00-8076-28743d1d8c73.webp","Лестница на третий этаж"],
    ["59275ba4-fdc3-44c6-8ee4-22e221d6638e.webp","Западное крыло · 306"],
    ["f4d762e7-0cdc-4519-b50a-df6ee0c56b9c.webp","Кейс с документами"],
    ["5c4c436f-69bb-4618-8b66-c6f1bf814a5b.jpg","Ключ под колесом"],
    ["eb7be260-2b55-4419-b27a-b886bb189e74.jpg","Ключ в кабине"],
  ],
  // health-care-privacy-part-3
  '5a68665c86f774255929b4c7:0': [
    ["Furgon-u-ozera.webp","Машина у озера"],
    ["Dver-mashiny-s-kotoroj-snimaetsya-proba-krovi.webp","Образец на двери"],
  ],
  '5a68665c86f774255929b4c7:1': [
    ["Furgon-u-ozera.webp","Машина у озера"],
  ],
  // fishing-gear
  '5a27b75b86f7742e97191958:0': [
    ["Mesto-dlya-zakladki-SV-98-i-Multitula.jpg","Лодка у волнореза"],
  ],
  '5a27b75b86f7742e97191958:1': [
    ["Mesto-dlya-zakladki-SV-98-i-Multitula.jpg","Лодка у волнореза"],
    ["Mesto-dlya-zakladki-SV-98-i-Multitula2.jpg","Точка закладки у лодки"],
  ],
  '5a27b75b86f7742e97191958:2': [
    ["Mesto-dlya-zakladki-SV-98-i-Multitula.jpg","Лодка у волнореза"],
    ["Mesto-dlya-zakladki-SV-98-i-Multitula2.jpg","Точка закладки у лодки"],
  ],
  // the-survivalist-path-thrifty
  '5d25b6be86f77444001e1b89:0': [
    ["QxxWELoN12.jpg","ЗБ-016 · вход"],
    ["Mesto-dlya-zakladki-predmetov-v-ZB-016.jpg","ЗБ-016 · закладка"],
  ],
  '5d25b6be86f77444001e1b89:1': [
    ["QxxWELoN12.jpg","ЗБ-016 · вход"],
    ["Mesto-dlya-zakladki-predmetov-v-ZB-016.jpg","ЗБ-016 · закладка"],
  ],
  '5d25b6be86f77444001e1b89:2': [
    ["loZPonzCRD.jpg","ЗБ-014 · вход"],
    ["E7n1kEEbTx.jpg","ЗБ-014 · закладка"],
  ],
  '5d25b6be86f77444001e1b89:3': [
    ["loZPonzCRD.jpg","ЗБ-014 · вход"],
    ["E7n1kEEbTx.jpg","ЗБ-014 · закладка"],
  ],
  // audit
  '638fcd23dc65553116701d33:0': [
    ["2e08c473-478b-48ad-abf1-e7baf5323ac6.webp","Здание «Финанс»"],
    ["dece906a-708a-46a3-8a11-3ccc576b7c55.webp","Налево через офис"],
    ["c5a8188b-dc3a-4bc8-93bd-493986df9cad.webp","Лестница наверх"],
    ["b7773239-a1f5-4d23-8a1a-eefe252464aa.webp","Направо на втором этаже"],
    ["b6559430-f284-4cc6-b83d-fb6c25a73aeb.webp","Красная папка"],
  ],
  // population-census
  '639135d89444fb141f4e6eea:0': [
    ["c4455b01-d515-4d19-9e6a-ee5b9083711c.webp","Здание переписи"],
    ["6413989d-7b94-42d2-80db-a26e2e6db026.webp","Шкаф"],
    ["dd499ef7-b395-493a-a13b-219282c18c3b.webp","Под лампой"],
    ["fc31ba90-a943-4c65-92b4-691eb47a72bb.webp","Тумбочка внизу"],
    ["c1224dbd-cc80-46dc-9059-73e8b0866aaa.webp","Письменный стол"],
    ["f2b5fd5f-047c-4309-ab48-d5ebb31b898e.webp","Книги наверху"],
  ],
  // the-key-to-success
  '5ae4498786f7744bde357695:0': [
    ["Pervaya-chast-knigi-v-magazine-Muzej-istorij-na-protiv-igrovyh-avtomatov.jpg","Книга 1 · «Музей»"],
  ],
  '5ae4498786f7744bde357695:1': [
    ["phpTWmu2P.webp","Книга 2 · книжный магазин"],
  ],
  // big-sale
  '5ae448e586f7744dcf0c2a67:0': [
    ["Avokado.jpg","AVOKADO"],
  ],
  '5ae448e586f7744dcf0c2a67:1': [
    ["KOSTIN.jpg","KOSTIN"],
  ],
  '5ae448e586f7744dcf0c2a67:2': [
    ["tRend.jpg","tRend"],
  ],
  '5ae448e586f7744dcf0c2a67:3': [
    ["DINO-CLOTHES.jpg","DINO CLOTHES"],
  ],
  '5ae448e586f7744dcf0c2a67:4': [
    ["TOP-BRAND.jpg","TOP BRAND"],
  ],
  // nostalgia
  '5d25e4ad86f77443e625e387:0': [
    ["94b7a625-f2b8-458e-87c5-13451d1f068f.webp","Коридор к номеру"],
    ["11923e10-debf-4847-92a5-7cb9be37eadb.webp","Альбом в тумбочке"],
  ],
  '5d25e4ad86f77443e625e387:1': [
    ["9d4aaccb-3e97-4bc2-bdec-d2d52353e6ae.webp","Санаторий · западное крыло"],
    ["e6272f19-0d51-4e00-8076-28743d1d8c73.webp","Подъём на третий этаж"],
    ["94b7a625-f2b8-458e-87c5-13451d1f068f.webp","Коридор к номеру"],
  ],
  // disease-history
  '60896e28e4a85c72ef3fa301:0': [
    ["pervyj-zhurnal-na-stellazhe.webp","Журнал 1 · стеллаж"],
  ],
  '60896e28e4a85c72ef3fa301:1': [
    ["vtoroj-zhurnal-na-polu-mezhdu-shkafami.webp","Журнал 2 · между шкафами"],
  ],
  // corporate-secrets
  '6179b3bdc7560e13d23eeb8d:0': [
    ["pervaya-papka.webp","Насосная · документы"],
  ],
  '6179b3bdc7560e13d23eeb8d:1': [
    ["vtoraya-papka.webp","Станция · отчёты"],
  ],
  // eagle-eye
  '5a27b80086f774429a5d7e20:0': [
    ["Глаз орла. Первый БПЛА (wecompress.com).png","Первый БПЛА"],
  ],
  '5a27b80086f774429a5d7e20:1': [
    ["1aeaa44f-acb9-4dbd-828d-f1b8c9fef0bf.webp","Второй БПЛА"],
    ["1466e55c-4db4-4ce5-b269-5d85bd3c7f8d.webp","Диск у деревни"],
  ],
  '5a27b80086f774429a5d7e20:2': [
    ["Глаз орла. Первый БПЛА (wecompress.com).png","Первый БПЛА"],
    ["e7002ed8-4b42-43cf-a6bb-67c19bbd807c.webp","Диск у лагеря"],
  ],
  '5a27b80086f774429a5d7e20:4': [
    ["1aeaa44f-acb9-4dbd-828d-f1b8c9fef0bf.webp","Второй БПЛА"],
  ],
  // health-care-privacy-part-1
  '5a68661a86f774500f48afb0:0': [
    ["22c36159-fda1-4f38-8cc8-81f0bc31ab85.webp","Скорая № 1"],
  ],
  '5a68661a86f774500f48afb0:1': [
    ["9a737451-c005-4a86-bb83-e7c3c3f43006.webp","Скорая № 2"],
  ],
  '5a68661a86f774500f48afb0:2': [
    ["67dc08a0-280a-4981-9a12-501cb261e27c.webp","Скорая № 3"],
  ],
  '5a68661a86f774500f48afb0:3': [
    ["ef66ed4d-956b-40e3-82d2-0de6a40bbd7b.webp","Скорая № 4 · коттеджи"],
  ],
  // missing-cargo
  '6179b4f16e9dd54ac275e407:0': [
    ["papka-informatora.jpg","Документы информатора"],
  ],
  '6179b4f16e9dd54ac275e407:1': [
    ["propavshij-vertolyot.jpg","Место падения вертолёта"],
  ],
  // cargo-x
  '5a27bb1e86f7741f27621b7e:0': [
    ["Zashhishhennyj-noutbuk-Toughbook.jpg","Ноутбук с данными о грузе"],
  ],
  // health-care-privacy-part-5
  '5a68669a86f774255929b4d4:0': [
    ["mesto-zakladki-poroha.webp","Завод · третий этаж"],
  ],
  '5a68669a86f774255929b4d4:1': [
    ["mesto-zakladki-poroha.webp","Завод · третий этаж"],
    ["mesto-zakladki-poroha-2.webp","Куда положить порох"],
  ],
  // the-bunker
  '5ede55112c95834b583f052a:0': [
    ["vhod-v-gospital.webp","Госпиталь"],
    ["podval-gospitalya.webp","Подвал"],
    ["vhod-v-bunker1.webp","Вход в бункер"],
  ],
  '5ede55112c95834b583f052a:1': [
    ["doroga-do-komnaty-upravleniya.webp","Путь через воду"],
    ["vhod-v-pomeshhenie-napolnennoe-vodoj.webp","Затопленная комната"],
    ["komnata-s-cisternoj.webp","Цистерна"],
    ["czentralnaya-dver-sleva.webp","Дверь слева"],
    ["vhod-v-komnatu-upravleniya.webp","Пультовая"],
  ],
  '5ede55112c95834b583f052a:2': [
    ["vhod-v-gospital.webp","Белый слон · вход"],
    ["podval-gospitalya.webp","Белый слон · подвал"],
  ],
  '5ede55112c95834b583f052a:3': [
    ["vhod-v-uchebnyj-korpus-cherez-pishheblok-chernyj-slon.webp","Чёрный слон · пищеблок"],
    ["spusk-v-podval-uchebnogo-korpusa-chernyj-slon.webp","Чёрный слон · лестница"],
    ["put-k-germozatvoru-uchebnogo-korpusa-chernyj-slon.webp","Коридор к затвору"],
    ["vhod-v-podzemnyj-bunker-uchebnogo-korpusa-chernyj-slon.webp","Вход из учебного корпуса"],
  ],
  '5ede55112c95834b583f052a:4': [
    ["spusk-v-podval-kazarmy-№1-chernaya-peshka.webp","Чёрная пешка · подвал"],
    ["vhod-v-podzemnyj-bunker-kazarmy-№1-chernaya-peshka.webp","Чёрная пешка · проход"],
  ],
  '5ede55112c95834b583f052a:5': [
    ["spusk-v-podval-kazarmy-№2-belaya-peshka.webp","Белая пешка · подвал"],
    ["vhod-v-podzemnyj-bunker-kazarmy-№2-belaya-peshka.webp","Белая пешка · проход"],
  ],
  '5ede55112c95834b583f052a:6': [
    ["vhod-v-CKVP-Norvinskij-2-(belyj korol)1.webp","Белый король · вход"],
    ["spusk-v-podval-czkvp-norvinskij-2-belyj-korol.webp","Белый король · подвал"],
    ["vhod-v-podzemnyj-bunker-czkvp-norvinskij-2-belyj-korol.webp","Белый король · проход"],
  ],
};
// Both Bunker tasks use the same five passages.
for (let i = 0; i < 5; i++) photos['5ede567cfa6dc072ce15d6e3:' + i] = photos['5ede55112c95834b583f052a:' + (i + 2)];

function photoButton(id, label = false) {
  if (!photos[id]) return '';
  const count = photos[id].length;
  return label
    ? btn('photo:' + id, icon('camera', 16) + 'Фото · ' + count, 'soft spaced accent')
    : ib('photo:' + id, 'camera', 'Фотоподсказка · ' + count, 'accent');
}

function nearbyPhoto(p) {
  if (!S.nearPhotos || !inMap(p) || replaying || preview || picking || page !== 'map') return '';
  let nearest, distance = 35;
  for (const goal of plan.order || []) {
    if (!photos[goal.id] || questLog().checked.includes(goal.id)) continue;
    for (const point of goal.points) {
      const d = Math.hypot(p[0] - point[0], p[1] - point[1]);
      if (d <= distance) {
        nearest = goal;
        distance = d;
      }
    }
  }
  return nearest ? btn('photo:' + nearest.id,
    icon('camera', 16) + (mini ? '' : 'Фото · ') + Math.round(distance) + ' м',
    'glass nearPhoto', nearest.text) : '';
}

const photoDialog = $('#photoDialog');
function showPhoto(id) {
  const list = photos[id];
  if (!list) return;
  const goal = plan.order?.find(o => o.id === id) ||
    cat.quests?.find(q => q.id === id.split(':')[0])?.goals.find(g => g.id === id);
  photoDialog.dataset.goal = id;
  photoDialog.dataset.index = '0';
  photoDialog.innerHTML =
    '<div class="between"><b class="clip" title="' + esc(goal?.text) + '">' +
    esc(goal?.text || 'Фотоподсказка') + '</b>' + ib('closePhoto','close','Закрыть · Esc') +
    '</div><div class="photoFrame"></div><div class="photoFoot">' +
    (list.length > 1 ? ib('photoStep:-1','right','Назад · ←','prev') : '') +
    '<div class="grow"><b class="caption"></b><small></small></div>' +
    (list.length > 1 ? ib('photoStep:1','right','Дальше · →') : '') + '</div>';
  stepPhoto(0);
  photoDialog.showModal();
}
function stepPhoto(delta) {
  const list = photos[photoDialog.dataset.goal];
  const index = (+photoDialog.dataset.index + delta + list.length) % list.length;
  photoDialog.dataset.index = index;
  const [file, text] = list[index];
  const frame = photoDialog.querySelector('.photoFrame');
  const img = new Image();
  img.referrerPolicy = 'no-referrer';
  img.alt = text;
  photoDialog.querySelector('.caption').textContent = text;
  photoDialog.querySelector('.photoFoot small').textContent = (index + 1) + ' / ' + list.length + '  ·  Tarkov.help';
  frame.innerHTML = '<small>Загружаю фото…</small>';
  img.hidden = true;
  frame.append(img);
  img.onload = () => {
    if (img.parentNode !== frame) return;
    frame.querySelector('small').remove();
    img.hidden = false;
  };
  img.onerror = () => {
    if (img.parentNode !== frame) return;
    frame.innerHTML = '<small>Фото недоступно</small>' + btn('photoStep:0','Повторить','soft');
  };
  img.src = 'https://cdn.tarkov.help/production/img/articles/' + encodeURIComponent(file);
}
photoDialog.onclose = () => {
  if (!photoDialog.open) photoDialog.replaceChildren();
};
