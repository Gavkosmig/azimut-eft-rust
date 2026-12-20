if (location.search === '?mode=0') {
  const post = (cmd, params = {}) => window.chrome.webview.postMessage({ cmd, ...params });
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const snap = async (name, mini = false) => {
    await sleep(360);
    post('snap', { name, mini });
    await sleep(150);
  };
  let errors = [],
    checks = [];
  const check = (v, id) => {
    (v ? checks : errors).push(id);
    post('test', { checks, errors });
  };
  window.onerror = (message, src, line) => check(false, message + ' ' + line);
  (async () => {
    for (let i = 0; i < 60 && !plan?.order; i++) await sleep(100);
    check(cat.quests.length === 506 && cat.maps.length === 10 && market === undefined, 'catalog');
    check(base.naturalWidth === 1600, 'map');
    hasFolder = true;
    header();
    await snap('board');
    openPage('tasks');
    term = 'рыболовные снасти';
    renderPage();
    const id = '5a27b75b86f7742e97191958';
    check($('#left').innerText.includes('Рыболовные снасти'), 'search');
    action('finish:' + id);
    action('mode:done');
    check($('#detail').innerText.includes('Вернуть в план'), 'completed');
    action('restore:' + id);
    check(S.active.includes(id), 'restore');
    await snap('journal');
    switchMap('shoreline');
    action('track:5c0d4c12d09282029f539173');
    S.start = [-330, 380];
    update();
    await sleep(500);
    action('tab:pack');
    check(Object.keys(plan.items).length === 4, 'pack');
    action('check:' + Object.keys(plan.items)[0]);
    await sleep(300);
    await snap('pack');
    action('tab:route');
    check(plan.order.length >= 3 && plan.length > 0, 'route');
    action('floor:First_Floor');
    await sleep(600);
    check(floorImage?.key === 'First_Floor', 'interior');
    action('floor:base');
    await snap('route');
    action('floor:auto');
    post('fixture');
    await sleep(1850);
    check(floorImage?.key === 'Third_Floor', 'auto floor by height and mask');
    post('new');
    await sleep(420);
    openPage('loot');
    for (let i = 0; i < 30 && !market; i++) await sleep(100);
    check(market.items.length === 5462, 'prices');
    term = 'GPU';
    renderPage();
    check($('#left').innerText.includes('Видеокарта'), 'loot');
    await snap('loot');
    openPage('hide');
    action('project:' + Object.keys(market.projects)[0]);
    action('projectTab:buy');
    check(!!$('[data-have]'), 'shopping');
    openPage('gear');
    await snap('prefs');
    openPage('room');
    check(!!$('.row'), 'rooms');
    openPage('replay');
    openPage('map');
    S.start = null;
    switchMap('terminal');
    await sleep(360);
    check(m.id === 'terminal' && plan.order.length === 0, 'terminal');
    switchMap('customs');
    await sleep(400);
    post('fixture');
    await sleep(1800);
    check(fix()?.p[0] === 150 && fix()?.h > 1.5, 'screenshot and heading');
    await snap('mini', true);
    post('test', { checks, errors, complete: true });
  })()
    .catch((e) => check(false, e.stack))
    .finally(() => setTimeout(() => post('quit'), 500));
}
