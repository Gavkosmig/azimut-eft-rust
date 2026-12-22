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
    action('select:657315df034d76585f032e01');
    $('.quest-actions [data-a^="showGoal:"]').click();
    check(
      page === 'map' &&
        m.id === 'ground-zero' &&
        preview?.points.length === 2 &&
        !S.active.length &&
        !S.checked.length,
      'preview untracked quest',
    );
    $('[data-a="stepGoal:1"]').click();
    const [u, v] = uv([101.04, 276.36]);
    check(target.x === u && target.y === v && !follow, 'next quest point');
    await sleep(900);
    check(
      hits.some((pt) => pt.id === 'preview-1'),
      'visible quest point',
    );
    await snap('goal');
    $('[data-a="backToQuest"]').click();
    check(
      page === 'tasks' && $('#detail h2').innerText.includes('Стрельба по баночкам'),
      'return to quest',
    );
    $('#detail .row [data-a^="showGoal:"]').click();
    check(preview?.points.length === 1 && !S.checked.length, 'individual objective without checking it');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    check(!preview && !$('.quest-preview'), 'dismiss quest preview');
    openPage('tasks');
    action('select:' + cat.quests.find((q) => !q.goals.some((o) => goalMaps(o).length)).id);
    check(
      !$('.quest-actions [data-a^="showGoal:"]') &&
        $('#detail').innerText.includes('нет точных координат'),
      'no coordinates',
    );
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
    $('.quest-actions [data-a^="showGoal:"]').click();
    check(
      m.id === 'shoreline' && preview?.points.length === 1 && preview.points[0].goals.length === 3,
      'shared quest point',
    );
    action('clear');
    action('tab:goals');
    $('#panel [data-a^="showGoal:"]').click();
    check(preview?.points[0].goals.length === 1 && !S.checked.length, 'preview from raid goals');
    action('clear');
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
    check(
      updates.auto && updates.portable && !!$('#updates [data-a="checkUpdate"]'),
      'automatic update defaults',
    );
    $('[data-a="autoUpdate"]').click();
    for (let i = 0; i < 30 && updates.auto; i++) await sleep(50);
    check(
      !updates.auto && $('[data-a="autoUpdate"]').ariaChecked === 'false',
      'disable automatic update',
    );
    const savedUpdate = updates;
    receive({ ...updates, state: 'downloading', message: '1.3.0' });
    check(!$('#updates [data-a="installUpdate"]') && !!$('.downloading'), 'no premature installation');
    receive({ ...updates, state: 'ready' });
    check(!!$('.update-badge') && !!$('#updates [data-a="installUpdate"]'), 'ready to restart');
    receive({ ...updates, state: 'error', message: 'Нет связи' });
    check(!$('.update-badge') && !!$('#updates [data-a="checkUpdate"]'), 'retry after update error');
    receive(savedUpdate);
    $('[data-a="autoUpdate"]').click();
    for (let i = 0; i < 30 && !updates.auto; i++) await sleep(50);
    check(updates.auto, 'enable automatic update');
    $('#toast').className = '';
    check(S.playerHalo && $('[data-a="playerHalo"]').ariaChecked === 'true', 'halo enabled by default');
    $('[data-a="playerHalo"]').click();
    check(!S.playerHalo && $('[data-a="playerHalo"]').ariaChecked === 'false', 'halo disabled');
    await snap('prefs');
    action('shotSettings');
    check(
      !W.shots.enabled && $('#shotKey').value === 'Mouse4' && $('#shotSeconds').value === '15',
      'auto screenshot defaults',
    );
    check(
      $('#shotKey option[value="F9"]').disabled && !!$('[data-a="capture:8"]'),
      'avoid shortcut conflicts',
    );
    const changeShot = async (control, value) => {
      const before = W;
      $(control).value = value;
      $(control).dispatchEvent(new Event('change', { bubbles: true }));
      for (let i = 0; i < 30 && W === before; i++) await sleep(50);
    };
    await changeShot('#shotKey', 'F6');
    await changeShot('#shotSeconds', '5');
    check(W.shots.key === 'F6' && W.shots.seconds === 5, 'set screenshot key and period');
    $('[data-a="toggleShots"]').click();
    for (let i = 0; i < 30 && !W.shots.enabled; i++) await sleep(50);
    check(
      W.shots.enabled && $('[data-a="toggleShots"]').ariaChecked === 'true',
      'enable auto screenshots',
    );
    await snap('shots');
    receive({ event: 'shotState', state: 'missing' });
    check(
      $('#shotStatus').innerText.includes('вручную') && $('#bar').innerText.includes('Пауза'),
      'pause on missing screenshot',
    );
    $('[data-a="toggleShots"]').click();
    for (let i = 0; i < 30 && W.shots.enabled; i++) await sleep(50);
    check(!W.shots.enabled && W.shots.key === 'F6', 'disable without losing key');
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
    await snap('miniClean', true);
    action('playerHalo');
    await snap('mini', true);
    action('playerHalo');
    post('test', { checks, errors, complete: true });
  })()
    .catch((e) => check(false, e.stack))
    .finally(() => setTimeout(() => post('quit'), 500));
}
