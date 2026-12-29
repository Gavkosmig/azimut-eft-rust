'use strict';
// Both windows count down to the same instant. Travel time excludes optional stops.
let raid = { end: 0, left: null };
function remaining(now = Date.now()) {
  return raid.end ? Math.max(0, Math.ceil((raid.end - now) / 1000)) : (raid.left ?? S.minutes * 60);
}
function timeText(seconds) {
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
function evacSeconds() {
  const d = plan.evac?.distance;
  return Number.isFinite(d) && !replaying ? Math.ceil(d / S.pace) + S.reserve * 60 : null;
}
function clockBadge() {
  if (mini && !raid.end && raid.left === null) return '';
  const content =
    icon(raid.left === null ? 'clock' : 'pause', 16) +
    (raid.estimated ? '≈' : '') +
    '<span id="seconds">' +
    timeText(remaining()) +
    '</span><span id="evac" hidden></span>';
  return (
    '<div class="glass countdown mono">' +
    (mini ? content : btn('clock', content, '', 'Таймер рейда')) +
    '</div>'
  );
}
function clockMenu() {
  const ready = !raid.end && raid.left === null;
  popup(
    '<h3>Таймер рейда</h3>' +
      (ready
        ? '<label class="between">Минуты до выхода<input id="minutes" min="1" max="120" type="number" value="' +
          S.minutes +
          '"></label>' +
          btn('timer:start', 'Запустить', 'primary wide spaced')
        : (raid.estimated
            ? '<small>Оценка по локации. При позднем входе или игре за Дикого сверьте остаток с EFT.</small>'
            : '') +
          '<div class="between"><label for="correction">Осталось в игре</label>' +
          '<input id="correction" type="text" maxlength="8" placeholder="ММ:СС" value="' +
          timeText(remaining()) + '">' + btn('timer:correct', 'Задать', 'soft') + '</div>' +
          '<div class="actions">' +
          (remaining()
            ? raid.end
              ? btn('timer:pause', 'Пауза', 'outlined wide')
              : btn('timer:resume', 'Продолжить', 'primary wide')
            : '') +
          btn('timer:reset', 'Сбросить', 'outlined wide') +
          '</div>') +
      btn('timer:sync', icon('camera',16)+'Сверить по снимку EFT', 'outlined wide spaced') +
      '<small>Покажите таймер в игре, сделайте снимок и проверьте распознанное время.</small>' +
      cap('Эвакуация') +
      '<label class="between">Темп<select id="pace">' +
      [[1.5,'Осторожно'],[2.5,'Шагом'],[4,'Бегом']].map(([n,name]) =>
        opt(n, name + ' · ' + n + ' м/с', S.pace === n)).join('') +
      '</select></label><label class="between">Запас<select id="reserve">' +
      [1,2,3,5].map(n => opt(n, n + ' мин', S.reserve === n)).join('') +
      '</select></label><p class="hint" id="estimate"></p>' +
      '<p class="hint">Сверьте время и доступность выхода в игре. Расчёт без остановок. Оповещения за 5 и 1 минуту сохраняются.</p>',
    true,
  );
  tickClock();
}
function timerAction(v) {
  if (v === 'sync') {
    openPage('scan');
    return scanAction('clock');
  }
  const now = Date.now();
  if (v === 'start') {
    const field = $('#minutes');
    if (!field.value || !field.checkValidity()) return toast('Укажите от 1 до 120 целых минут');
    S.minutes = field.valueAsNumber;
    save();
    raid = { end: now + S.minutes * 60000, left: null };
  } else if (v === 'correct') {
    const seconds = clockSeconds($('#correction').value.trim());
    if (!seconds) return toast('Введите время от 00:01 до 120:00');
    raid = raid.left !== null
      ? { end: 0, left: seconds }
      : { end: now + seconds * 1000, left: null };
  } else if (v === 'pause') raid = { ...raid, end: 0, left: remaining(now) };
  else if (v === 'resume') raid = { ...raid, end: now + raid.left * 1000, left: null };
  else raid = { end: 0, left: null };
  popup();
  redraw();
}
let lastTime, lastEnd, warnedExit;
function tickClock() {
  const reading = $('#scanTime');
  if (+reading?.dataset.end && document.activeElement !== reading)
    reading.value = timeText(Math.max(0, Math.ceil((+reading.dataset.end - Date.now())/1000)));
  const badge = $('#seconds');
  if (!badge) return;
  const t = remaining();
  badge.textContent = timeText(t);
  const dock = badge.closest('.countdown');
  const need = evacSeconds(), out = $('#evac'), estimate = $('#estimate');
  const due = !!raid.end && t > 0 && need !== null && t <= need;
  out.hidden = need === null || (!raid.end && raid.left === null) || !t;
  if (!out.hidden) out.textContent = due ? 'Пора на выход' : 'Выход ≈' + timeText(need);
  if (estimate) estimate.textContent = need === null ? 'Для расчёта задайте старт и выберите доступный выход.' :
    plan.evac.name + ' · ' + Math.round(plan.evac.distance) + ' м' +
    (plan.evac.roads ? ' по маршруту' : plan.evac.partial ? ' с прямыми участками' : ' по прямой') +
    ' · ≈' + timeText(need) + ' с запасом';
  dock.classList.toggle('running', !!raid.end);
  dock.classList.toggle('urgent', due || !!raid.end && t <= 60);
  dock.classList.toggle('soon', !!raid.end && t > 60 && t <= 300);
  if (!raid.end || need === null || t > need + 30) warnedExit = null;
  if (due && warnedExit !== plan.evac.name) {
    warnedExit = plan.evac.name;
    toast('Пора на выход · ' + warnedExit + ' · ≈' + timeText(need) + ' с запасом');
  } else if (raid.end && lastEnd === raid.end && lastTime > t) {
    if (!t) toast('Время рейда истекло');
    else if (t <= 60 && lastTime > 60) toast('До конца рейда меньше минуты');
    else if (t <= 300 && lastTime > 300) toast('До конца рейда 5 минут');
  }
  lastTime = t;
  lastEnd = raid.end;
}
setInterval(tickClock, 500);
