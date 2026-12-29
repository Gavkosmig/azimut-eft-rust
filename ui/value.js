'use strict';

function keepIndex(personal = false) {
  const needs = new Map();
  if (!market) return needs;
  const log = questLog();
  const have = { ...S.have };
  const priority = (p) => S.projects.includes(p.id) ? 0 : log.active.includes(p.id) ? 1 :
    p.kind === 'Q' ? 2 : 3;
  const projects = Object.values(market.projects)
    .filter((p) => !log.done.includes(p.id) &&
      (!personal || S.projects.includes(p.id) || log.active.includes(p.id)))
    .sort((a, b) => priority(a) - priority(b) || a.level - b.level);
  for (const p of projects) {
    const shopping = S.projects.includes(p.id);
    const active = log.active.includes(p.id);
    const source = p.kind === 'H' ? 'Убежище' : active ? 'Активно' : 'Задание';
    const level = Number(p.level) > 0 ? ' ур. ' + p.level : '';
    const title = (shopping ? 'В покупках · ' : '') + source + ' · ' + p.name + level;
    for (const part of p.parts) {
      if (p.kind === 'Q' && log.checked.includes(p.id + ':' + turnInGoal[part.id])) continue;
      const chosen = part.options.includes(S.choices[part.id]) ? S.choices[part.id] : null;
      const options = shopping || chosen ? [chosen || part.options[0]] : part.options;
      for (const id of options) {
        const key = id + '-' + Number(part.fir);
        const used = shopping ? Math.min(have[key] || 0, part.qty) : 0;
        if (used) have[key] -= used;
        if (used === part.qty) continue;
        const reason = title + ' × ' + (part.qty - used) + (part.fir ? ' · из рейда' : '') +
          (options.length > 1 ? ' · вариант' : '');
        if (!needs.has(id)) needs.set(id, []);
        needs.get(id).push(reason);
      }
    }
  }
  return needs;
}

function neededLoot() {
  const grouped = new Map();
  for (const [id, reasons] of keepIndex(true)) {
    const item = market.by[id];
    if (!item) continue;
    for (const p of market.spots[id]?.[m.id] || []) {
      const key = p.join(',');
      if (!grouped.has(key)) grouped.set(key, {p, items:new Map()});
      grouped.get(key).items.set(item.name, reasons.join(' · '));
    }
  }
  return Array.from(grouped, ([key,{p,items}]) => ({
    p, id:'need-' + key, type:'needed', name:[...items.keys()].join(' / '),
    text:[...items].map(([name,reason]) => (items.size > 1 ? name + ' · ' : '') + reason).join(' • '),
  }));
}

function keepReasons(itemId, needs = keepIndex()) {
  return needs.get(itemId) || [];
}

function keyReturn(price, uses, loot, limit = 9999) {
  if (!(price > 0 && uses > 0)) return 'Укажите цену и число открытий';
  if (Number(uses) > limit || price > 999999999 || loot > 999999999 || loot < 0 ||
      ![price, uses, loot].every((x) => Number.isInteger(Number(x)))) return 'Проверьте значения полей';
  const cost = money(Math.ceil(price / uses)) + ' за открытие';
  if (loot === '') return cost;
  const net = loot * uses - price;
  const result = net < 0 ? 'не окупится' : 'до окупаемости · ' + Math.ceil(price / loot) + ' откр.';
  return cost + ' · ' + result + ' · итог ' + (net < 0 ? '−' : '+') +
    Math.abs(net).toLocaleString('ru') + ' ₽';
}

const keyDrafts = new Map();
function keyCard(s) {
  if (!market) return '<small>Загрузка цен…</small>';
  const item = market.items.find((x) => x.name === s.key);
  if (!item) return '<small>Ключа нет в каталоге цен.</small>';
  const pair = s.key.includes('Kiba Arms');
  const keys = pair ? market.items.filter((x) => x.id in keyUses && x.name.includes('Kiba Arms')) : [item];
  const prices = keys.map((x) => quote(x)[0]);
  const price = prices.every((n) => n > 0) ? prices.reduce((a, b) => a + b) : 0;
  const stale = keys.some((x) => Date.now() - Date.parse(quote(x)[1]) > 86400000);
  const uses = Math.min(...keys.map((x) => keyUses[x.id] || 0));
  const index = item.id + '-' + s.i;
  const draft = keyDrafts.get(index);
  const fields = draft || [price || '', uses || '', ''];
  const input = (label, i, max, min = 1) =>
    '<label>' + label + '<input type="number" min="' + min + '" max="' + max +
    '" value="' + esc(fields[i]) + '" placeholder="—"></label>';
  return '<details class="keyCost" data-cost="' + index + '"' + (draft ? ' open' : '') + '>' +
    '<summary>Окупаемость · ' + (pair ? 'оба ключа · ' : '') +
    (price ? money(price) : money(prices.find((n) => n <= 0))) +
    (uses ? ' / ' + uses + ' откр.' : '') + (price && stale ? ' · цена старше суток' : '') +
    '<output>' + keyReturn(...fields, uses || 9999) + '</output></summary>' +
    '<div>' + input('Цена, ₽', 0, 999999999) + input('Открытий', 1, uses || 9999) +
    input('Лут за раз, ₽', 2, 999999999, 0) + '</div>' +
    '<small>По умолчанию цена барахолки PvP и полный ресурс. Введите среднюю выручку за открытие с учётом потерь и комиссии.</small>' +
    '<button class="soft" data-a="resetKey:' + index + '">Сбросить расчёт</button></details>';
}

document.addEventListener('input', (e) => {
  const box = e.target.closest('.keyCost');
  if (!box) return;
  const inputs = [...box.querySelectorAll('input')];
  const fields = inputs.map((el) => el.value);
  keyDrafts.set(box.dataset.cost, fields);
  box.querySelector('output').textContent = keyReturn(...fields, Number(inputs[1].max));
});

function invertIds(groups) {
  const result = {};
  for (const [value, ids] of Object.entries(groups))
    for (const id of ids.split(' ')) result[id] = Number(value);
  return result;
}

// Tarkov.dev PvP snapshots. Map giveItem objective IDs to the zero-based
// journal positions in assets/quests.txt and door key IDs to properties.uses.
// https://json.tarkov.dev/regular/tasks and /regular/items (Dec 2026).
const turnInGoal = invertIds({
  0: "5a27d34586f7744e1115b327 596a10d886f7741ddf11dbf0 6661a28be2cdba6a469447c7 6606bd2aa49db36b69b6dbf9 6633a85e347a2a2b4051a26b 6606d08b4e2e27ca2d80085e 5a28127b86f7743808504ecc 66675a4567c0cf0989946e12 5d6fb8a886f77449db3db8b6 67ebc5f501052193cdb4c9ac 5d6fbf0f86f77449d97f738e 5c11427386f77430ff393793 5c52da5886f7747364267a14 6669acb8c4d34bd547a4d2ac 684180b0b22d582a57c5a8d7 67af6dd0f5685508d9050158 67af6e1ee67a772b14e08061 60effdac12fec20321367038 67af7037f7937389517f0569 67af70d60ef31f2d26f1a4d5 67af7168fab0681948d9ed8b 67af71c90036a462a17a72d3 59689f7586f7740d14064726 597867e986f7741b265c6bd3 59ca1b4f86f774509a270943 5a03289686f7745dbc6c5063 5ae9bc6e86f7746e0026222c 5b4789b586f7744d190d8f43 5b47905886f7746807461fe2 6a57553be11c6adb225f69b3 5d24ba7886f77439c92d6baa 60e8174d0367e10a450f7818 61e6e679b350e406c823a205 61e703205ca3b3783662be2b 61e704a123374d168a4576a8 6749aa9b1badcb1e8056d769 68ee1cc7e8b13097f525e6f2 69c27887c921a0bbeb1889f5 6a7ae35b2dbf91eb050af95e 61e6f5a1eea2935bc018a2c7 69ce213a298a6529b30d7136",
  1: "65817bf31404f3565aef9fec 596a20ac86f7741ddf17dbf4 665ef4f08f3a505364a8ab09 6661a2ae387c59056c822add 6606bd6768f8018fffebd998 5ac5055a86f7745cae22b582 5ac5e79986f7747398341847 66675a50f15c3daac1fcb57d 5d8a09d386f77410b4225d13 5969f99286f77456630ea442 5d27491686f77475aa5cf5b9 5b47886986f7744d1a393e65 6a95a8872d9b4a2f551f564d 67a0dcf4ff6f74931359b9f9 60e73397479eef59b01b0bd5 6616819ac7c53d7769413d9c 66168239957ac58c30b29135 5d4bfe7c86f7744a9c66b316 59ca29ab86f77445ab133c86 5edac1040880da21347b3845 6a60703aaa77a4b86e07aa3b 6a59e2a8a6c70ef1422952ee 5e382fef86f7741e53790d40 5e383a6386f77465910ce1f5 661681edabe376e7d6eab98f 661682aed31d408548016468 5c51bed886f77478bb033461 5e4d4ac186f774264f758338 5e4d515e86f77438b2195246 6669766290442b8d8e0688b3 67af6f1d268fd33c21524a02 67af7055a7ffd02753b8c5bd 67af70e894e1096f325b8050 67af7178ea4fed9c667abb17 67af71d6a6e77337205f5bfe 59689eb886f7740d137ebfc3 6a541b897b253a0f64adfafc 596a1f1586f77420d2328077 5ab8d44c86f7745b2325bd0c 5979ee4586f7743ec214c7a5 5a0328cb86f77456b91543b8 6a5cd11e5cf929b0f5d76816 5ac5082586f77418804f7d4c 5ac5eff886f7740f43322559 5ae454a086f7742be909a81a 5ae455be86f7742dc043c969 5ae9bea886f77468ab400e64 5ae45d9386f774178f23774a 5b478a0986f7744d190d8f46 5c1129ed86f7746569440e88 6a575543bb648e3e317d5bbf 5c139eb686f7747878361a72 5d2710e686f7742e9019a6b2 6a43cea5c14049e0e90eba57 6a6a1ccf4bcac1a5fe2344f3 5d27446f86f77475a86565a3 6a5ffd702c6091f279537d66 6a5ab8ac7119466cb512579d 60e82c5926b88043510e0ad7 60e81795479eef59b01b0bdf 60e74302d1a062318d3d225f 6a5cd4d03a5504087ed636d3 617fc08b30ccff6c7c37fcd3 61e6e68db2728a406f4ad009 61e7034b95a8910716185486 6582b05dc992d6dcc0a40c75 66672a1a928cfea6db3ff6cb 6740a33685a62f9581c2beaf 6744a964dc1b1e2ee134ffeb 6744a9dfef61d56e020b5c54 67a0da26a3b8d254347b8634 6a5424ae135497b9df0c68c2 69ce204c8702b378f9091e4e 69ce1e30e2c52320f2eba4ee 69ce21e990144e437802b1e3",
  2: "6661a2bf4846fd2b6ba30f90 66675a5b89c89dbbf90361d5 59c50f1686f77412ef2c01e7 6761f6f1bacf72169272e381 6761ff17cdc36bd66102e9d8 5c0be66c86f7744523489ab2 5b0548e686f7740306753506 5c122c5f86f77437e44bcb0e 5c51bf8786f77416a11e5cb2 67af6f7961ee5d07d0c210c9 67af70650fa4c937ca034063 67af70f3cfdf90b749b5eb36 67af71f19ce81d8ebb21530f 596b470c86f77457ca18618a 5ae9b7c886f774307c29df56 6a576acbc13842ba359b767f 6a5a98a3540d8d824a49d5bd 6a57554a8715a99f675a8191 5d271a3486f774483c7bdb12 5d272a0b86f7745ba2701532 5f04935cde3b9e0ecf03d864 60cfa5a85f9e6175514de2e3 6a5a962ba945960673b0e2d2 6a5a96d23542bf577a87a59d 675c1f311bd716cdb87947d1 6a033442e041f8512e182c8e 69c278f14dc0363079d5bb40 6a7ae35b2dbf91eb050af960",
  3: "59675e1d86f77414b07f137d 5ac505e186f7740bdf2ceabe 5ac5e88e86f7741c5804f9db 66675a66e7b6dbc6ff88de91 6761f7d086fd2d9c941b8aa3 6a95a8e483572ba27e63803e 60e733b80367e10a450f7807 6761ff17cdc36bd66102e9d9 5c0be69086f7743c9c1ecf43 5d4c028c86f774389001e027 59ca29ab86f77445ab431c86 59ca2c3086f77445aa0ddc15 5edac1530880da21347b3846 62a70094ec21e50cad3b670b 5e38356d86f7742993306cac 5e383a6386f77465910ce1f7 5c51bfb186f77478bd516d37 5e4d4ac186f774264f75833a 5e4d515e86f77438b2195248 666976ab1a6ef5fa7b813883 67af70fe8c503a010078afd0 596b472686f77457c7006f8a 5ac5084d86f7740bde1b0031 5ae4543686f7742dc043c903 5ae4562086f774498b05e0dc 5ae9b93b86f7746e0026221a 5af07a0286f7747dba10d8ac 5b478a3786f77470315db7fa 6a60b0d2b5ca989d33e5b7e0 6a5a98b4ef24027a7f3438be 5b4790a886f774563c7a489f 5c112a1b86f774656777d1ae 6a5755579da173f9a707240f 5c139eb686f7747878361a73 5d7782c686f7742fa732bf07 60e7432875131b4e61703b7a 66672a9e351098ce6dee9d3e",
  4: "59c93d4e86f774496b698953 667c252898eab887725ef789 6761f7f87b309912d6b5f2a9 6761ff17cdc36bd66102e9da 6848100b00afffa81f09e36d 62a700c2ec21e50cad3b670c 5c51bfc286f77478bc7ae1d9 67af710c5662b533d9f5b9ca 5979fc9286f77426d702a0f5 62a70058ec21e50cad3b6709 6a575575a7263e4961397d13 5f0495458654d20be3564f4c 63a98cdf655ec5555b4aa9e6",
  5: "59c93d8086f7742a19140436 5ac5062586f774587c327395 5ac5e98886f77479bc6ca201 667c25452c353b0176f883d1 6761f87227aeff895cef62c5 6a95a937518167abea315039 60f0284e8b669d08a35bfada 6761ff17cdc36bd66102e9e1 6848100b00afffa81f09e36e 59ca2cbe86f7740fe95c3e52 5edac1b2930f5454f51dcac4 60e866c50cef122b414a156c 68481881f43abfdda2058371 5e3835e886f77429910d4465 5e383a6386f77465910ce1f9 5c51c03186f7740ada3f2c3d 5e4d4ac186f774264f75833c 5e4d515e86f77438b219524a 666977849154974010adb5ec 67af7117f8c948d02b632085 5a28023f86f774528903dd1e 5b478a8486f7744d1c35328b 6a5761ff44baf1d1830bfa5c 60e7449875131b4e61703b7e 6a5684f79688ddb4fea39af6 66672b18eba38faad31d29c3",
  6: "59c93d9c86f7742f6923add3 667c257562774a862480925c 6848100b00afffa81f09e36f 60e866f926b88043510e0adf 68481881f43abfdda2058372 5c51c24c86f77416a11e5cb7 67af7121aeed86a73d8653be 5f0495b8efefac7f7227de63",
  7: "59c93dbf86f7742a424eaa34 667c25970b2c3c93bfc0f204 6a95a98c997002fdfe0d5ec4 62a70110eb3cb46d9a0bba78 6848100b00afffa81f09e376 5edac1fccc183c769d778bd3 60e867265d67b234af3d392c 68481881f43abfdda2058373 5ec7998dc1683c0db84484e7 666977ca5fa54985173f8e2c 67af712cf5f86ab56db8f198 60e744c9d1a062318d3d2262 66672b47d515c72d9075fe64 69c27909f96f171f6982c4c7",
  8: "667c25a8b3d49a2e3f4bd05c 60f028f85caf08029e0d6277 68481881f43abfdda205837a 5ec79b3ced84ad5ddb58e24c 69c278fff569bda0e2652705",
  9: "667c25b7b4419ddadbe352be 6a95a9c3126e28968d9ba926 5edac2582ddc9e4c802cd970 62a70168eb3cb46d9a0bba7a 5ec79c5ac1683c0db84484eb 666978023255d2720cbdf76d 62a7019ea9a0ea77981b57da 66672b88a8236f9caf29c39e",
  10: "667c25eeb3fba3b8f07b9193 5ec79fb273279f683254baaa",
  11: "667c26159bd3d32fb565578e 5edac2a260bdcc7ff3558127 5f75d4558f70ca7a1d684dac 6667308a456e86f33c87437c",
  12: "5f75d521edb90b73913272a3",
  13: "5edac2e10bb72a50635c2bf9 6a084bc9ce9c4801ea14c706 666730d6386cf75012a431f2",
  14: "60d06e921bdece56c249cc0c",
  15: "693c3a908ad994118b846d63 6667310584936a1238607d39",
  16: "6a084c37c6b1ebf9df80c786",
  17: "693c3a9fc17c9edbfc58325a 6667314ae24cc783e69ad784",
  18: "6a084c7cb25ea24598c24753",
  19: "60d06f3420a6283a506aeb69",
  20: "693c3aacf0cd3ec97007f2c1",
  21: "6a68c0143bc6154298306d6d",
  22: "60e827faf09904268a4dbc40",
  23: "693c3ab82b0477e3de2b2312",
  24: "6a68c04e7ab222e7c1296c8e",
  25: "6a68c051610fac58d50fd62c",
  26: "6a68c0540358801696d6c0e4",
  27: "60d074211bdece56c249cc13",
  28: "60d074ef401d874962160aee",
  29: "62a6ff004de19a4c3422ea5d",
  30: "62a6ff141c307729c3264f96",
  31: "62a6ff203e015d7ce1151d8a",
  32: "62a6ff454de19a4c3422ea5e",
  33: "62a6ff633e015d7ce1151d8b",
  34: "62a6ff6b3e015d7ce1151d8c",
  35: "62a6ff7f1c307729c3264f97",
  36: "62a6ff897230237f257cac2a",
  37: "62a6ffaa7230237f257cac2c",
  38: "62a6ffb4a9a0ea77981b57d5",
  39: "62a6ffbcec21e50cad3b6708",
  40: "65b10c6a8511b7ef8694e060",
  41: "66b4bcc0e6d7bc4faf7f817c",
  42: "66b4bcec0f6e68013a5f0bac",
  43: "66b4bd0fe194ef246734689e",
});
const keyUses = invertIds({
  0: "68cc09872bdcc15c010c2668 6866adbe09b973bf45094339 6866ad3853330f9b83064cf9",
  1: "6398fd8ad3de3849057f5128 63a39e1d234195315d4020bd 63a397d3af870e651d58e65b 64ce572331dd890873175115 64d4b23dc1b37504b41ac2b6 658199aa38c79576a2569e13 593962ca86f774068014d9af 6a8d581fe74010bf70069d83 6939948dc2ceb9acd7082eb2 5d08d21286f774736e7c94c3",
  2: "6582dbf0b8d7830efc45016f 664d4b0103ef2c61246afb56",
  5: "68c14b734a7e0bada00f8fd4 664d3dd590294949fe2d81b7 664d3de85f2355673b09aed5 664d3ddfdda2e85aca370d75 664d3db6db5dea2bad286955 5937ee6486f77408994ba448",
  10: "63a3a93f8a56922e82001f5d 64ccc25f95763a1ae376e447 5780cf7f2459777de4559322 6761a6f90575f25e020816a4 66acd6702b17692df20144c0 5e42c81886f7742a01529f57 5e42c83786f7742a021fdf3c 62987dfc402c7f69bf010923 5d80c60f86f77440373c4ece 5d80c62a86f7744036212b3f 5ede7a8229445733cb4c18e2 679b9716597ba2ed120c3d3f 6761a6ccd9bbb27ad703c48a",
  20: "63a39fc0af870e651d58e6ae 68e960db934bf7b02d005dab 63a399193901f439517cafb6 63a39fdf1e21260da44a0256 68e96180901b9b10270f1eed 68c165f1903341d88b092b2a 67ee7680562d5057e60ccc3a 68e95d71a3d110355b03e529 68e95f4fa4a577e907015787 5448ba0b4bdc2d02308b456c 68e9654d72488961110dbf69",
  40: "63a39f08cd6db0635c197600 63a71ed21031ac76fe773c7f 63a39667c9b3aa4b61683e98 63a39f6e64283b5e9c56b289 63a39fd1c9b3aa4b61683efb 63a71eb5b7f4570d3a29316b 64ccc2111779ad6ba200a139 63a39dfe3901f439517cafba 63a39e49cd6db0635c1975fc 63a39df18a56922e82001f25 63a39cb1c9b3aa4b61683ee2 63a39ce4cd6db0635c1975fa 63a71e922b25f7513905ca20 64ccc1ec1779ad6ba200a137 63a71e781031ac76fe773c7d 63a71e86b7f4570d3a293169 64ccc1f4ff54fb38131acf27 64ccc1d4a0f13c24561edf27 63a39c7964283b5e9c56b280 63a39c69af870e651d58e6aa 64ccc1fe088064307e14a6f7 64ccc24de61ea448b507d34d 64ccc206793ca11c8f450a38 64ccc268c41e91416064ebc7 64ccc246ff54fb38131acf29 6582dc4b6ba9e979af6b79f4 6582dc5740562727a654ebb1 6582dbe43a2e5248357dbe9a 658199972dc4e60f6d556a2f 6581998038c79576a2569e11 658199a0490414548c0fa83b 5913877a86f774432f15d444 5780d0652459777df90dcb74 5780cfa52459777dfb276eb1 59387a4986f77401cc236e62 5913915886f774123603c392 5938603e86f77435642354f4 591382d986f774465a6413a7 59136e1e86f774432f15d133 591383f186f7744a4c5edcf3 59136a4486f774447a1ed172 5780cf692459777de4559321 5780cf722459777a5108b9a1 5672c92d4bdc2d180f8b4567 5938504186f7740991483f30 59148c8a86f774197930e983 593aa4be86f77457f56379f8 5914578086f774123569ffa4 5780cda02459777b272ede61 5938994586f774523a425196 5780cf942459777df90dcb72 5780cf9e2459777df90dcb73 5780d0532459777a5108b9a2 5913611c86f77479e0084092 5780d07a2459777de4559324 6aa2f73005eae7bedb0ad83e 5da743f586f7744014504f72 6aa2f6565d82e97ee9076820 5938144586f77473c2087145 5ad5d49886f77455f9731921 5ad5d64486f774079b080af8 5ad5cfbd86f7742c825d6104 5ad5d20586f77449be26d877 5ad5ccd186f774446d5706e9 5ad5db3786f7743568421cce 5ad5d7d286f77450166e0a89 5addaffe86f77470b455f900 5e42c71586f7747f245e1343 61a64428a8c6aa1b795f0ba1 62987cb98081af308d7558c8 62987c658081af308d7558c6 66265d7be65f224b2e17c6aa 61a6446f4b5f8b70f451b166 61a6444b8c141d68246e2d2f 62987da96188c076bc0d8c51 62987e26a77ec735f90a2995 62a9cb937377a65d7b070cef 61a64492ba05ef10d62adcc1 61aa81fcb225ac1ead7957c3 5d80c88d86f77440556dbf07 5d80c78786f774403a401e3e 5d95d6be86f77424444eb3a7 5d80cb5686f77440545d1286 5d80cb3886f77440556dbf09 5d95d6fa86f77424484aa5e9 5d80ccac86f77470841ff452 5d80c6fc86f774403a401e3c 5d80ccdd86f77474f7575e02 5d80cd1a86f77402aa362f42 5d80c6c586f77440351beef1 5d947d4e86f774447b415895 5d947d3886f774447b415893 5d9f1fa686f774726974a992 5d8e0e0e86f774321140eb56 5d80c66d86f774405611c7d6 5d8e0db586f7744450412a42 5ede7b0c6d23e5473e6e8c66 5da46e3886f774653b7a83fe 5d8e3ecc86f774414c78d05e 5d80c8f586f77440373c4ed0 5da5cdcd86f774529238fb9b 5d80c95986f77440351beef3 5d80ca9086f774403a401e40 5d80c93086f7744036212b41 5d80cab086f77440535be201 5d80cbd886f77470855c26c2 5d8e15b686f774445103b190 5a0eb6ac86f7743124037a28 5eff09cd30a7dc22fd1ddfed 5a0dc95c86f77452440fc675 5a0ea64786f7741707720468 5a0dc45586f7742f6b0b73e3 5a145d4786f7744cbb6f4a12 5a144dfd86f77445cb5a0982 5a0ea79b86f7741d4a35298e 5a13ef7e86f7741290491063 5a0ee37f86f774023657a86f 5a0eec9686f77402ac5c39f2 5a0ee4b586f7743698200d22 5a0ee34586f774023b6ee092 5a0eecf686f7740350630097 5a0ee30786f774023b6ee08f 5a13f35286f77413ef1436b0 5a0eee1486f77402aa773226 5a0eed4386f77405112912aa 5a145d7b86f7744cbb6f4a13 5a145ebb86f77458f1796f05 5a13f46386f7741dd7384b04 5a13f24186f77410e57c5626 5a13eebd86f7746fd639aa93 5a0ec6d286f7742c0b518fb5 5a1452ee86f7746f33111763 5a13ef0686f7746e5a411744 5a144bdb86f7741d374bbde0 591afe0186f77431bd616a11 61aa5ba8018e9821b7368da9 61aa5b7db225ac1ead7957c1 61aa5b518f5e7a39b41416e2",
});
