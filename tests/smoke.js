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
    const waitFor = async (test) => {
      for (let i = 0; i < 60 && !test(); i++) await sleep(50);
      return !!test();
    };
    check(
      await waitFor(() => typeof approaches !== 'undefined' && approaches?.length),
      'spawn flow field',
    );
    action('view3d');
    action('layer:heat');
    await sleep(250);
    check(S.view3d && geometry().pitch < 1 && !!relief && !!heatImage, 'buildings and heat layer');
    const pin = [120, 80],
      back = point(...screen(pin));
    check(Math.hypot(pin[0] - back[0], pin[1] - back[1]) < 0.0001, '3D picking');
    await snap('terrain');
    const edge = surface(800, 120);
    edge.fillStyle = '#1a2632';
    edge.fillRect(0, 55, 12, 24);
    const model = buildings(edge.canvas).getContext('2d');
    check(!model.getImageData(790, 0, 10, 120).data.some(Boolean), 'building clipped at map edge');
    action('layer:heat');
    action('tilt:35');
    popup();
    target = { x: 0.4, y: 0.47, z: 2 };
    await snap('buildings');
    check(Math.abs(geometry().pitch - Math.cos((35 * Math.PI) / 180)) < 0.001, 'change tilt');
    resetView();
    action('view3d');
    check(geometry().pitch === 1 && !S.layers.includes('heat'), 'return to 2D');
    action('clock');
    $('#minutes').value = 12;
    action('timer:start');
    check(remaining() === 720 && !!raid.end, 'start countdown');
    action('timer:pause');
    check(raid.left === 720 && !raid.end, 'pause clock');
    action('clock');
    update();
    check(!!$('[data-a="timer:resume"]'), 'timer popup survives position update');
    action('timer:resume');
    check(remaining(raid.end + 1000) === 0, 'clock stops at zero');
    raid.end = Date.now() + 290000;
    tickClock();
    check(!!$('.countdown.soon'), 'five-minute warning');
    raid.end = Date.now() + 59000;
    tickClock();
    check(!!$('.countdown.urgent'), 'one-minute warning');
    action('timer:reset');
    check(!raid.end && raid.left === null, 'reset clock');
    check(
      routeGaps([1, 1], {
        path: [
          [1, 2],
          [4, 2],
        ],
        p: [4, 3],
      }).length === 2,
      'unverified connectors',
    );
    S.start = world(0.83, 0.56);
    S.side = 'none';
    const room = spots.findIndex((s) => s.kind === 'lock' && uv(s.p)[0] < 0.42);
    action('room:' + room);
    await waitFor(() => plan.order[0]?.path?.length);
    const road = plan.order[0]?.path?.map(uv);
    check(
      road?.some(([u, v], i) => i && road[i - 1][0] > 0.717 && u <= 0.717 && v > 0.46 && v < 0.64),
      'Customs bridge',
    );
    S.start = null;
    S.side = 'pmc';
    action('room:' + room);
    for (const loc of cat.maps) {
      switchMap(loc.id);
      check(await waitFor(() => Array.isArray(approaches) && base.naturalWidth), 'terrain ' + loc.id);
    }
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
    check(await waitFor(() => plan.order.some((o) => o.path?.length > 2)), 'route follows terrain');
    check(
      plan.order.every(
        (o) => !o.path || o.leg + 0.001 >= Math.hypot(o.path[0][0] - o.p[0], o.path[0][1] - o.p[1]),
      ),
      'road distances',
    );
    action('routing:direct');
    check(await waitFor(() => !plan.order.some((o) => o.path)), 'direct mode');
    action('routing:roads');
    action('floor:First_Floor');
    await sleep(600);
    check(floorImage?.key === 'First_Floor', 'interior');
    action('floor:base');
    await snap('route');
    action('floor:auto');
    action('view3d');
    post('fixture');
    await sleep(1850);
    check(floorImage?.key === 'Third_Floor', 'auto floor by height and mask');
    action('view3d');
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
    action('clock');
    action('timer:start');
    action('view3d');
    action('layer:heat');
    await snap('miniRaid', true);
    const ask = window.confirm;
    window.confirm = () => true;
    action('new');
    check(!raid.end && raid.left === null, 'new raid clears timer');
    action('clock');
    action('timer:start');
    switchMap('woods');
    check(!raid.end && raid.left === null, 'map switch clears timer');
    window.confirm = ask;
    post('test', { checks, errors, complete: true });
  })()
    .catch((e) => check(false, e.stack))
    .finally(() => setTimeout(() => post('quit'), 500));
}
