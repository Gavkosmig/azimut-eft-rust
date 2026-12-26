const paths = {
  clock: 'M12 3a9 9 0 1 1 0 18 9 9 0 1 1 0-18 M12 7v5l4 2',
  map: 'M3 5l6-3 6 3 6-3v17l-6 3-6-3-6 3z M9 2v17 M15 5v17',
  tasks: 'M9 5H5v16h14V5h-4 M9 3h6v4H9z M8 13l3 3 5-6',
  loot: 'M3 7l9-5 9 5v10l-9 5-9-5z M3 7l9 5 9-5 M12 12v10 M8 4l9 5',
  room: 'M15 14a6 6 0 1 0-5-5L2 17v5h5v-3h3v-3z M16 7h.3',
  hide: 'M3 10l9-8 9 8v11H3z M8 21v-8h8v8',
  replay: 'M3 11a9 9 0 1 1 1 6 M3 5v6h6 M12 7v5l4 2',
  gear: 'M10 2h4l.7 2.6 2.2 1.2 2.6-.6 2 3.6-1.9 1.9v2.6l1.9 1.9-2 3.6-2.6-.6-2.2 1.2L14 22h-4l-.7-2.6-2.2-1.2-2.6.6-2-3.6 1.9-1.9v-2.6L2.5 8.8l2-3.6 2.6.6 2.2-1.2z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  squad: 'M14 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M2 20c0-7 15-7 15 0 M17 5a4 4 0 0 1 0 7 M19 15q3 1 3 5',
  mini: 'M3 4h18v16H3z M12 7h6v6h-6z',
  power: 'M12 2v10 M6.5 5.5a9 9 0 1 0 11 0',
  down: 'M6 9l6 6 6-6',
  right: 'M9 5l7 7-7 7',
  back: 'M19 12H5l7-7 M5 12l7 7',
  arrow: 'M4 12h16l-7-7 M20 12l-7 7',
  pin: 'M19 10c0 5-7 12-7 12S5 15 5 10a7 7 0 0 1 14 0 M14.5 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  focus: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0 M12 1v6 M12 17v6 M1 12h6 M17 12h6 M12 12h.2',
  layers: 'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  plus: 'M4 12h16 M12 4v16',
  minus: 'M4 12h16',
  close: 'M5 5l14 14M19 5L5 19',
  check: 'M4 12l5 5L20 6',
  expand: 'M9 4H4v5 M15 4h5v5 M4 15v5h5 M15 20h5v-5',
  lock: 'M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  exit: 'M10 4H4v16h6 M10 12h12l-5-5 M22 12l-5 5',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  route:
    'M7 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M22 19a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M7 5h10a3.5 3.5 0 0 1 0 7H7a3.5 3.5 0 0 0 0 7h10',
  star: 'M12 2l3 6.5 7 .9-5 5 1.1 7L12 18l-6.1 3.4 1.1-7-5-5 7-.9z',
  refresh: 'M20 9a9 9 0 1 0 0 7 M20 3v6h-6',
  camera: 'M3 7h5l2-3h4l2 3h5v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  bag: 'M5 7h14l2 14H3z M9 9V6a3 3 0 0 1 6 0v3',
  signal: 'M4 18v2 M9 14v6 M14 10v10 M19 5v15',
  folder: 'M2 5h7l3 3h10v12H2z',
  aim: 'M3 12l18-9-7 18-3-8z',
  play: 'M6 3l15 9-15 9z',
  pause: 'M8 4v16M16 4v16',
};
const icon = (name, size = 18) =>
  '<svg width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  (paths[name] || '') +
  '"/></svg>';
const logo =
  '<svg width="37" height="37" viewBox="0 0 40 40"><path fill="currentColor" d="M20 1 39 36 20 26 1 36z"/><path fill="#111411" d="m20 12 7 14-7-4-7 4z"/><path fill="currentColor" d="m20 31 5 3-5 5-5-5z"/></svg>';
