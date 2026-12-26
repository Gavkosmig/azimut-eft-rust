'use strict';
// Only duration is a preference. Both windows count down to the same instant.
let raid = { end: 0, left: null };
function remaining(now = Date.now()) {
  return raid.end ? Math.max(0, Math.ceil((raid.end - now) / 1000)) : (raid.left ?? S.minutes * 60);
}
function timeText(seconds) {
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':');
}
function clockBadge() {
  if (mini && !raid.end && raid.left === null) return '';
  const content =
    icon(raid.left === null ? 'clock' : 'pause', 16) +
    '<span id="seconds">' +
    timeText(remaining()) +
    '</span>';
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
        : '<div class="actions">' +
          (remaining()
            ? raid.end
              ? btn('timer:pause', 'Пауза', 'outlined wide')
              : btn('timer:resume', 'Продолжить', 'primary wide')
            : '') +
          btn('timer:reset', 'Сбросить', 'outlined wide') +
          '</div>') +
      '<p class="hint">Сверьте время с игрой. Предупреждения за 5 минут и за минуту до конца.</p>',
    true,
  );
}
function timerAction(v) {
  const now = Date.now();
  if (v === 'start') {
    const field = $('#minutes');
    if (!field.value || !field.checkValidity()) return toast('Укажите от 1 до 120 целых минут');
    S.minutes = field.valueAsNumber;
    save();
    raid = { end: now + S.minutes * 60000, left: null };
  } else if (v === 'pause') raid = { end: 0, left: remaining(now) };
  else if (v === 'resume') raid = { end: now + raid.left * 1000, left: null };
  else raid = { end: 0, left: null };
  popup();
  redraw();
}
let lastTime;
function tickClock() {
  const badge = $('#seconds');
  if (!badge) return;
  const t = remaining();
  badge.textContent = timeText(t);
  const dock = badge.closest('.countdown');
  dock.classList.toggle('running', !!raid.end);
  dock.classList.toggle('urgent', !!raid.end && t <= 60);
  dock.classList.toggle('soon', !!raid.end && t > 60 && t <= 300);
  if (raid.end && lastTime > t) {
    if (!t) toast('Время рейда истекло');
    else if (t <= 60 && lastTime > 60) toast('До конца рейда меньше минуты');
    else if (t <= 300 && lastTime > 300) toast('До конца рейда 5 минут');
  }
  lastTime = t;
}
setInterval(tickClock, 500);
