// Movixio's icons. The rules (the canvas's Rules screen):
//   - a 24×24 grid, the drawing between 3 and 21;
//   - one line of 1.9, round ends and corners, no fills; solid are only what plays (play, pause, next) and the star;
//   - the colour of the text around it (currentColor); red (#ff3b3b) means «now / new / playing» and nothing else.
// The same glyphs as in movixio-desk/src/icons.tsx and movixio-ui (ROW_ICON, RAIL_ICON): change them together.

const solid = 'fill="currentColor" stroke="none"';
const dot = (x, y, r = 1.15) => `<circle cx="${x}" cy="${y}" r="${r}" ${solid}/>`;
const ring = '<circle cx="12" cy="12" r="8.5"/>';
const user = '<circle cx="12" cy="8.5" r="3.8"/><path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5"/>';
const bookmark = '<path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z"/>';
const bell = '<path d="M6.2 16.5V11a5.8 5.8 0 0 1 11.6 0v5.5l1.6 2H4.6z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>';
const flame = '<path d="M12.6 3.2c.3 3.3 5.6 5.5 5.6 10.8a6.2 6.2 0 0 1-12.4 0c0-2.2 1-3.9 2.5-5.1.1 1.6.7 2.6 1.7 3.1-.4-3.3.3-6.6 2.6-8.8z"/>';
const spark = '<path d="M12 3.5c.8 4.8 3.7 7.7 8.5 8.5-4.8.8-7.7 3.7-8.5 8.5-.8-4.8-3.7-7.7-8.5-8.5 4.8-.8 7.7-3.7 8.5-8.5z"/>';
const bubble = '<path d="M5.5 4.5h13a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-6.3l-4.7 3.7v-3.7h-2a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z"/>';
const corners = '<path d="M8.5 4H6a2 2 0 0 0-2 2v2.5M15.5 4H18a2 2 0 0 1 2 2v2.5M8.5 20H6a2 2 0 0 1-2-2v-2.5M15.5 20H18a2 2 0 0 0 2-2v-2.5"/>';
const mic = '<rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5M9 20.5h6"/>';
const doc = '<path d="M7 3.5h7l4.5 4.5v11a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z"/><path d="M13.8 3.8v4.4h4.4"/>';
const sliders = '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h9M17 17h3"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="15" cy="17" r="2"/>';

export const ICONS = {
  // sections
  home: '<path d="M3.5 10.7 12 3.6l8.5 7.1V19a1.5 1.5 0 0 1-1.5 1.5h-4v-6H9v6H5A1.5 1.5 0 0 1 3.5 19z"/>',
  feed: '<rect x="3.5" y="4" width="17" height="9" rx="2.5"/><path d="M3.8 16.8h16.4M3.8 20.2h10"/>',
  movie: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M8 4.5v15M16 4.5v15M3.5 9.5H8M3.5 14.5H8M16 9.5h4.5M16 14.5h4.5"/>',
  tv: '<rect x="3.5" y="4.5" width="17" height="12" rx="2.5"/><path d="M8.5 20.2h7M12 16.8v3.2"/>',
  cartoon: '<path d="m12 3.6 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  anime: '<path d="M3.5 4.8c5.6 1.5 11.4 1.5 17 0M5.3 10.2h13.4M7.8 6.1v14.4M16.2 6.1v14.4M12 6v4"/>',
  dorama: '<path d="M12 2.8v2.8M12 18.4v2.8M8.4 5.6h7.2M8.4 18.4h7.2"/><path d="M8.4 5.6C6 7 4.6 9.3 4.6 12s1.4 5 3.8 6.4M15.6 5.6C18 7 19.4 9.3 19.4 12s-1.4 5-3.8 6.4M12 5.6v12.8"/>',
  catalog: '<rect x="3.5" y="10" width="17" height="10.5" rx="2.5"/><path d="M6 6.8h12M8.6 3.6h6.8"/>',
  collection: '<rect x="3.5" y="4" width="4.6" height="16" rx="1.4"/><rect x="8.1" y="4" width="4.6" height="16" rx="1.4"/><path d="m14.4 6.1 2.4-.7a1 1 0 0 1 1.2.7l3 11.6a1 1 0 0 1-.7 1.2l-2.4.7a1 1 0 0 1-1.2-.7l-3-11.6a1 1 0 0 1 .7-1.2z"/>',
  categories: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8"/>',
  favorite: '<path d="M4.8 8h7.9a1 1 0 0 1 1 1v11.4l-4.9-3.3-5 3.3V9a1 1 0 0 1 1-1z"/><path d="M8.5 5a1.4 1.4 0 0 1 1.4-1.4h8.7a1.4 1.4 0 0 1 1.4 1.4v11.6l-2.7-1.8"/>',
  bookmark,
  folder: '<path d="M3.5 7.2a2 2 0 0 1 2-2h3.6a2 2 0 0 1 1.6.8l1.1 1.5h6.7a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>',
  history: '<path d="M4.4 9A8.3 8.3 0 1 1 3.7 12.4"/><path d="M4 4.6V9h4.4M12 7.6V12l3 2"/>',
  time: ring + '<path d="M12 7.5V12l3 2"/>',
  subscribes: '<rect x="3.5" y="8" width="17" height="12.5" rx="2.5"/><path d="M7 4.6h10M9 14.4l2.2 2.2 4-4.3"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3.4v3.4M16 3.4v3.4"/>' + dot(8, 13.7) + dot(12, 13.7) + dot(16, 13.7) + dot(8, 17) + dot(12, 17),
  hd: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 9.2v5.6M10.6 9.2v5.6M7 12h3.6M14 9.2h1a2 2 0 0 1 2 2v1.6a2 2 0 0 1-2 2h-1z"/>',
  adult: '<path d="M15.8 4.4A8.5 8.5 0 1 0 19.8 8.6M19 2.8v4M17 4.8h4"/><path d="m7.4 10 1.5-1.1v6.4"/><circle cx="13.6" cy="10.4" r="1.6"/><circle cx="13.6" cy="13.7" r="1.75"/>',
  torrent: '<path d="M5 4.5h4.4v7.2a2.6 2.6 0 0 0 5.2 0V4.5H19v7.2a7 7 0 0 1-14 0zM5 8.3h4.4M14.6 8.3H19"/>',
  fire: flame,
  trophy: '<path d="M7.8 3.8h8.4v5.6a4.2 4.2 0 0 1-8.4 0z"/><path d="M7.8 5.4H4.3v1.3A3.4 3.4 0 0 0 7.8 10M16.2 5.4h3.5v1.3a3.4 3.4 0 0 1-3.5 3.3M12 13.6v3.2M8.3 20.3h7.4c0-2-1.5-3.5-3.7-3.5s-3.7 1.5-3.7 3.5z"/>',

  // people and reactions
  user,
  friends: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.8-3 3.2-4.8 6-4.8s5.2 1.8 6 4.8M15.5 5.6a3.2 3.2 0 0 1 0 6M17.5 14.9c1.8.6 3 2.2 3.5 4.6"/>',
  like: '<path d="M7.5 10.6 11 4.4c.5-.9 1.6-1.2 2.4-.7.8.4 1.1 1.3.9 2.1l-.9 3.6h4.9a2 2 0 0 1 2 2.4l-1.4 6.6a2 2 0 0 1-2 1.6H7.5zM3.5 11.5c0-.5.4-.9.9-.9h3.1V20H4.4a.9.9 0 0 1-.9-.9z"/>',
  heart: '<path d="M12 20.2C6.9 16.6 3.5 13.3 3.5 9.4a4.6 4.6 0 0 1 4.6-4.7c1.7 0 3.1.9 3.9 2.3.8-1.4 2.2-2.3 3.9-2.3a4.6 4.6 0 0 1 4.6 4.7c0 3.9-3.4 7.2-8.5 10.8z"/>',
  smile: ring + '<path d="M8.4 13.8c.8 1.5 2 2.3 3.6 2.3s2.8-.8 3.6-2.3"/>' + dot(9.2, 9.8) + dot(14.8, 9.8),
  laugh: ring + '<path d="M7.6 12.6h8.8a4.4 4.4 0 0 1-8.8 0zM8.2 9.4l1.6-.9M15.8 9.4l-1.6-.9"/>',
  sad: ring + '<path d="M8.6 16c.8-1.3 1.9-2 3.4-2s2.6.7 3.4 2M8 8.9l1.9-.7M16 8.9l-1.9-.7"/>' + dot(9.2, 11.2) + dot(14.8, 11.2),
  comment: bubble + '<path d="M7.8 8.7h8.4M7.8 12.2h5"/>',
  profanity: bubble + '<path d="M9.6 7.6 8.8 13.4M12.6 7.6l-.8 5.8M7.7 9.3h5.6M7.4 11.7H13M16 7.6v3.2"/>' + dot(16, 13.1, 1),
  star: '<path d="M12 3.3 14.6 8.6l5.9.9-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9L3.5 9.5l5.9-.9z" fill="currentColor"/>',
  swords: '<path d="M4 4h3l9.3 9.3M20 4h-3l-9.3 9.3M13.2 17.4l4.2-4.2M10.8 17.4l-4.2-4.2M15.6 15.6l4 4M8.4 15.6l-4 4"/>',
  ghost: '<path d="M5.3 20.3V10.8a6.7 6.7 0 0 1 13.4 0v9.5L16.4 18l-2.2 2.3L12 18l-2.2 2.3L7.6 18z"/>' + dot(9.6, 10.8, 1.25) + dot(14.4, 10.8, 1.25),
  gender: '<circle cx="8.2" cy="9" r="4.2"/><path d="M8.2 13.4v7M5.6 17.2h5.2"/><circle cx="15" cy="14.6" r="4.2"/><path d="m18 11.6 3-3M17.8 8.4H21v3.2"/>',
  gauge: '<path d="M5.6 18.2a8.6 8.6 0 1 1 12.8 0M12 13.6l3.8-4.2"/>' + dot(12, 13.6, 1.5),
  bolt: '<path d="M13.4 3.5 5.6 13.4H11l-.9 7.1 8.3-10.4h-5.6z"/>',

  // actions
  search: '<circle cx="11" cy="11" r="6.8"/><path d="m20.2 20.2-4.3-4.3"/>',
  autosearch: '<circle cx="11" cy="11" r="7.3"/><path d="m20.5 20.5-4.2-4.2"/><path d="m9.4 8.2 4.3 2.8-4.3 2.8z" fill="currentColor"/>',
  filter: sliders,
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  list: '<path d="M4 7h16M4 12h16M4 17h10"/>',
  dots: dot(5.2, 12, 1.8) + dot(12, 12, 1.8) + dot(18.8, 12, 1.8),
  info: ring + '<path d="M12 11.2v5"/>' + dot(12, 8, 1.2),
  alert: ring + '<path d="M12 7.6v5"/>' + dot(12, 16, 1.2),
  warning: '<path d="M10.7 4.6 3.2 17.7a1.5 1.5 0 0 0 1.3 2.3h15a1.5 1.5 0 0 0 1.3-2.3L13.3 4.6a1.5 1.5 0 0 0-2.6 0z"/><path d="M12 9.4v4.2"/>' + dot(12, 16.7, 1.1),
  bell,
  bellNew: bell + '<circle cx="18" cy="6" r="3" fill="#ff3b3b" stroke="none"/>',
  edit: '<path d="m4.2 19.8.9-4.1L15.8 5a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.3 18.9z"/><path d="m13.9 7 3.1 3.1"/>',
  copy: '<rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M5.6 15.5H5A1.5 1.5 0 0 1 3.5 14V5A1.5 1.5 0 0 1 5 3.5h9A1.5 1.5 0 0 1 15.5 5v.6"/>',
  add: ring + '<path d="M12 8.2v7.6M8.2 12h7.6"/>',
  check: '<path d="M4.5 12.5l4.8 4.8L19.5 7"/>',
  viewed: ring + '<path d="m8.3 12.3 2.5 2.5 4.9-5.2"/>',
  view: '<path d="M2.8 12C4.9 8 8.2 6 12 6s7.1 2 9.2 6c-2.1 4-5.4 6-9.2 6s-7.1-2-9.2-6z"/><circle cx="12" cy="12" r="2.9"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5M12 14.4v2.2"/>',
  shield: '<path d="M12 3.5 5 6.3v5.2c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6.3z"/><path d="m9 12 2.2 2.2L15.5 10"/>',
  shieldOff: '<path d="M8 5.1l4-1.6 7 2.8v5.2c0 1.6-.4 3-1.1 4.2M15.5 18.6c-1 .8-2.2 1.5-3.5 1.9-4-1.4-7-4.7-7-9V6.8M4 4l16 16"/>',
  share: '<path d="M12 14.5V4M7.8 8.2 12 4l4.2 4.2M5 12.5v6A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-6"/>',
  download: '<path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/>',
  doc: doc + '<path d="M9 12.4h6M9 16h4"/>',
  docDown: doc + '<path d="M12 11v6M9.6 14.8 12 17.2l2.4-2.4"/>',
  backup: '<path d="M7 18.5a4 4 0 0 1-.6-8 5.7 5.7 0 0 1 11.1-.6 4.3 4.3 0 0 1-.3 8.6"/><path d="M12 20.5v-7.6M9.2 15.4l2.8-2.8 2.8 2.8"/>',
  up: '<path d="m5.5 15 6.5-6.5 6.5 6.5"/>',
  down: '<path d="m5.5 9 6.5 6.5L18.5 9"/>',
  back: '<path d="M14.8 5 7.8 12l7 7"/>',
  next: '<path d="m9.2 5 7 7-7 7"/>',
  close: '<path d="M6.2 6.2l11.6 11.6M17.8 6.2 6.2 17.8"/>',
  refresh: '<path d="M19.6 9A8.3 8.3 0 1 0 20.3 12.4"/><path d="M20 4.6V9h-4.4"/>',
  fullscreen: corners,
  cast: '<path d="M4 8.6V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-4.2M4 12.2a6.8 6.8 0 0 1 6.8 6.8M4 15.7A3.3 3.3 0 0 1 7.3 19"/>' + dot(4.4, 18.7, 1.1),
  spark,
  sparks: '<path d="M10.5 5.5c.7 4.2 3.3 6.8 7.5 7.5-4.2.7-6.8 3.3-7.5 7.5C9.8 16.3 7.2 13.7 3 13c4.2-.7 6.8-3.3 7.5-7.5zM18.5 3.2v4.6M16.2 5.5h4.6"/>',
  bulb: '<path d="M8.6 15.6a6 6 0 1 1 6.8 0c-.6.5-.9 1.1-.9 1.9h-5c0-.8-.3-1.4-.9-1.9zM9.8 20.5h4.4"/>',
  pulse: '<path d="M3 12.5h4l3-7.5 4.4 14 2.6-6.5h4"/>',

  // settings
  layout: '<rect x="3.5" y="4" width="7" height="16" rx="2"/><rect x="13.5" y="4" width="7" height="7" rx="2"/><rect x="13.5" y="14" width="7" height="6" rx="2"/>',
  rows: '<rect x="3.5" y="5" width="17" height="5.5" rx="1.8"/><rect x="3.5" y="13.8" width="17" height="5.5" rx="1.8"/>',
  plugin: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="M12 8.5v7M8.5 12h7"/>',
  parser: '<path d="M4 6h11M4 11h7M4 16h5"/><circle cx="16" cy="15" r="3.7"/><path d="m18.7 17.7 2.3 2.3"/>',
  server: '<rect x="3.5" y="3.8" width="17" height="6.6" rx="2"/><rect x="3.5" y="13.6" width="17" height="6.6" rx="2"/><path d="M11 7.1h5.5M11 16.9h5.5"/>' + dot(7.2, 7.1, 1.2) + dot(7.2, 16.9, 1.2),
  code: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M9 9.4 6.6 12 9 14.6M15 9.4l2.4 2.6-2.4 2.6M12.8 8.9l-1.6 6.2"/>',
  console: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="m7.4 9.4 2.8 2.6-2.8 2.6M12.6 15h4"/>',
  minipc: '<rect x="4.5" y="3.5" width="15" height="17" rx="3"/><path d="M8 7.7h8M8 11.2h4"/>' + dot(15.6, 16.8, 1.2),
  toggle: '<rect x="4" y="4" width="16" height="16" rx="4.5"/><path d="m8.2 12.3 2.6 2.6 5-5.4" class="dot" opacity="0"/>',
  hourglass: '<path d="M6 3.8h12M6 20.2h12M7.5 3.8c0 4.4 4.5 5.2 4.5 8.2s-4.5 3.8-4.5 8.2M16.5 3.8c0 4.4-4.5 5.2-4.5 8.2s4.5 3.8 4.5 8.2"/>',

  // the player
  play: `<path d="M7.2 4.6c0-1.2 1.3-1.9 2.3-1.3l10.4 6.9c.9.6.9 1.9 0 2.5L9.5 19.6c-1 .7-2.3-.1-2.3-1.3z" ${solid}/>`,
  pause: `<rect x="5.5" y="4" width="4.6" height="16" rx="1.6" ${solid}/><rect x="13.9" y="4" width="4.6" height="16" rx="1.6" ${solid}/>`,
  nextTrack: `<path d="M4.6 6c0-1.2 1.3-1.9 2.3-1.2l8.3 5.9c.9.6.9 2 0 2.6l-8.3 5.9c-1 .7-2.3 0-2.3-1.2z" ${solid}/><rect x="17" y="4.5" width="2.8" height="15" rx="1.4" ${solid}/>`,
  prevTrack: `<path d="M19.4 6c0-1.2-1.3-1.9-2.3-1.2l-8.3 5.9c-.9.6-.9 2 0 2.6l8.3 5.9c1 .7 2.3 0 2.3-1.2z" ${solid}/><rect x="4.2" y="4.5" width="2.8" height="15" rx="1.4" ${solid}/>`,
  playRing: ring + `<path d="m10 8.6 5.4 3.4-5.4 3.4z" fill="currentColor"/>`,
  trailer: '<rect x="3.5" y="5" width="17" height="14" rx="3.5"/><path d="m10.4 9.2 4.4 2.8-4.4 2.8z" fill="currentColor"/>',
  playlist: '<path d="M4 6.5h16M4 12h8M4 17.5h8"/><path d="m16 12.6 4.6 2.9-4.6 2.9z" fill="currentColor"/>',
  volume: '<path d="M4 9.6h3.4L12.6 5v14l-5.2-4.6H4z"/><path d="M16 9.2a4 4 0 0 1 0 5.6M18.6 6.6a7.7 7.7 0 0 1 0 10.8"/>',
  subs: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M6.8 11h4M13.6 11h3.6M6.8 15h6.6M16.2 15h1"/>',
  mic,
  pip: `<path d="M20.5 10.4V7A2.5 2.5 0 0 0 18 4.5H6A2.5 2.5 0 0 0 3.5 7v9A2.5 2.5 0 0 0 6 18.5h3.6"/><rect x="12.8" y="13.3" width="8.4" height="6.6" rx="1.8" ${solid}/>`,
  wave: '<path d="M4 10.2v3.6M8 7v10M12 4.2v15.6M16 7.6v8.8M20 10.2v3.6"/>',

  // the on-screen keyboard
  backspace: '<path d="M9 5h9.5a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-1.5-.7L3 12l4.5-6.3A2 2 0 0 1 9 5zM11 9.4l5.2 5.2M16.2 9.4 11 14.6"/>',
  enter: '<path d="M20 5.5v5a3 3 0 0 1-3 3H4.5M9 9l-4.5 4.5L9 18"/>',
  globe: ring + '<path d="M3.7 12h16.6M12 3.5c2.6 2.5 3.9 5.3 3.9 8.5s-1.3 6-3.9 8.5c-2.6-2.5-3.9-5.3-3.9-8.5s1.3-6 3.9-8.5z"/>',
  shift: '<path d="M12 4 4.5 11.8H8.7v7.4a.8.8 0 0 0 .8.8h5a.8.8 0 0 0 .8-.8v-7.4h4.2z"/>',

  // music
  note: '<path d="M9 17.4V6.2l10-2.2v11.2"/><circle cx="6.4" cy="17.4" r="2.6"/><circle cx="16.4" cy="15.2" r="2.6"/>',
  shuffle: '<path d="M16.5 4.5H20V8M20 4.5 4.5 19.5M16.5 19.5H20V16M20 19.5l-5.2-5M4.5 4.5l4.7 4.5"/>',
  repeat: '<path d="m16.5 3 3.5 3.5L16.5 10M4 11.5v-1a4 4 0 0 1 4-4h12M7.5 21 4 17.5 7.5 14M20 12.5v1a4 4 0 0 1-4 4H4"/>',
  repeatOne: '<path d="m16.5 3 3.5 3.5L16.5 10M4 11.5v-1a4 4 0 0 1 4-4h12M7.5 21 4 17.5 7.5 14M20 12.5v1a4 4 0 0 1-4 4H4M11 10.8l1.4-.9v4.4"/>',
  infinity: '<path d="M6.6 8.4a3.6 3.6 0 1 0 0 7.2c3.4 0 7.4-7.2 10.8-7.2a3.6 3.6 0 1 1 0 7.2c-3.4 0-7.4-7.2-10.8-7.2z"/>',
  timer: '<circle cx="12" cy="13.2" r="7.3"/><path d="M12 9.2v4l2.6 1.7M9.4 3h5.2"/>',
  swap: '<path d="M4 8.5h14.5M15 5l3.5 3.5L15 12M20 15.5H5.5M9 12l-3.5 3.5L9 19"/>',
  skip: '<path d="M4 6.2v11.6l7.6-5.8zM12.6 6.2v11.6l7.6-5.8z"/>'
};

/** The red letter with the play sign, traced from the logo (tools/player-ui/pwa/logo.png), 125×105. */
export const MARK = 'M2.7 103.4V12.6C2.7 6.6 7.4 2.3 12.6 2.3c2.6 0 5 .8 7 2.2l42.9 28.9L105.4 4.5c2-1.4 4.4-2.2 7-2.2 5.2 0 9.9 4.3 9.9 10.3v90.8h-20.7V32.1L69.5 53.6c-4.3 2.8-9.7 2.8-14 0L23.2 32.1v71.3z' +
  'M38.2 66c0-4.3 4.7-7 8.4-4.8l22.5 13.7c3.6 2.2 3.6 7.6 0 9.8L48 97.6c-4.2 2.6-9.8-.2-9.8-5.1z';
export const RED = '#ff3b3b';
export const GROUND = '#09080d';
const TILE = '#15131b'; // a card that has no picture yet
const FAINT = '#34323d'; // the drawing on it

// Lampa's boxes fit its drawings edge to edge: the 24 grid without its margin keeps the size on screen,
// and 1.7 in it is the same line as 1.9 in the full grid.
const LINE = 'fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"';
export const BOX = '2 2 20 20';
const need = name => {
  if (!ICONS[name]) throw new Error('no such icon: ' + name);
  return ICONS[name];
};

/** What goes inside <symbol viewBox=BOX> of Lampa's sprite. */
export const symbol = name => `<g ${LINE}>${need(name)}</g>`;
export const box = name => name === 'settings' ? '0 0 24 24' : BOX; // the gear takes the whole grid
export const svg = (name, attrs = '') => `<svg ${attrs}viewBox="${box(name)}" ${LINE}>${need(name)}</svg>`;

/** An empty screen: three posters, the middle one says what is not here yet. */
const scene = name => `<g fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">` +
  '<g opacity=".22"><rect x="24" y="33" width="44" height="64" rx="9"/><path d="M25.5 108.5h26"/><rect x="152" y="33" width="44" height="64" rx="9"/><path d="M153.5 108.5h19"/></g>' +
  '<rect x="79" y="17" width="62" height="92" rx="12"/><path d="M81 122h34" opacity=".45"/></g>' +
  `<g transform="translate(90 43) scale(1.667)" ${LINE}>${need(name)}</g>`;

/** Drawings that are not a glyph on the grid: [viewBox, inside]. */
export const ART = {
  sceneBookmark: ['0 0 220 140', scene('bookmark')],
  sceneHistory: ['0 0 220 140', scene('history')],
  sceneTorrent: ['0 0 220 140', scene('torrent')],
  sceneSubscribes: ['0 0 220 140', scene('bell')],
  sceneUser: ['0 0 220 140', scene('user')],
  sceneLogin: ['0 0 220 140', scene('lock')],
  sceneStar: ['0 0 220 140', scene('cartoon')],
  sceneEmpty: ['0 0 220 140', scene('search')],
  sceneServer: ['0 0 220 140', scene('server')],
  skeletonText: ['0 0 185 181', [[150, .67], [70, .6], [104, .5], [185, .42], [159, .3], [81, .18], [113, .08]].map(([w, o], i) =>
    `<rect y="${i * 28}" width="${w}" height="12" rx="6" fill="currentColor" fill-opacity="${o}"/>`).join('')],
  skeletonCard: ['0 0 161 277', '<rect width="161" height="221" rx="16" fill="currentColor" fill-opacity=".6"/><rect y="241" width="128" height="12" rx="6" fill="currentColor" fill-opacity=".6"/><rect y="265" width="44" height="12" rx="6" fill="currentColor" fill-opacity=".35"/>'],
  avatar: ['0 0 48 48', '<circle cx="24" cy="24" r="24" fill="currentColor" fill-opacity=".14"/><g transform="translate(9.6 8.6) scale(1.2)" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">' + user + '</g>'],
  remote: ['0 0 137 186', '<rect x="21.5" y="1.5" width="94" height="200" rx="26" fill="#17161d" stroke="#3a3845" stroke-width="3"/><circle cx="43" cy="24" r="6" fill="#ff3b3b"/><circle cx="94" cy="24" r="3" fill="#6d6a7a"/>' +
    '<circle cx="68.5" cy="92" r="39" fill="#2a2833"/><circle cx="68.5" cy="92" r="16" fill="#f5f4f8"/>' +
    '<g fill="none" stroke="#f5f4f8" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="m62.5 66.5 6-6 6 6M62.5 117.5l6 6 6-6M43 86l-6 6 6 6M94 86l6 6-6 6"/></g>' +
    '<g fill="#2a2833"><rect x="36" y="146" width="28" height="13" rx="6.5"/><rect x="73" y="146" width="28" height="13" rx="6.5"/><rect x="36" y="168" width="28" height="13" rx="6.5"/><rect x="73" y="168" width="28" height="13" rx="6.5"/></g>'],
  pinPad: ['0 0 77 77', '<circle cx="38.5" cy="38.5" r="38" fill="#2a2833"/><circle cx="38.5" cy="38.5" r="17" fill="#17161d" stroke="#45424f" stroke-width="2"/><g fill="none" stroke="#a19eae" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m34.5 13 4-4 4 4M34.5 64l4 4 4-4M13 34.5l-4 4 4 4M64 34.5l4 4-4 4"/></g>'],
  backRing: ['0 0 24 24', '<circle cx="12" cy="12" r="11" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1.4"/><path d="M13.6 7.6 9.2 12l4.4 4.4" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>'],
  logo: ['0 0 125 105', `<path d="${MARK}" fill="${RED}"/>`]
};
export const art = (name, attrs = '') => `<svg ${attrs}viewBox="${ART[name][0]}" fill="none">${ART[name][1]}</svg>`;

// ---------------------------------------------------------------- files (an <img> or a background: colours are fixed)

const file = (body, viewBox, size) => `<svg xmlns="http://www.w3.org/2000/svg" ${size ? `width="${size[0]}" height="${size[1]}" ` : ''}viewBox="${viewBox}" fill="none">${body}</svg>\n`;
const white = s => s.replaceAll('currentColor', '#fff');
const glyph = (name, viewBox = box(name), size = [40, 40]) => file(white(symbol(name)), viewBox, size);
const letters = (d, w, h) => file(`<path d="${d}" stroke="#fff" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>`, `0 0 ${w} ${h}`, [w, h]);
const poster = inside => file(`<rect width="300" height="450" fill="${TILE}"/>${inside}`, '0 0 300 450', [300, 450]);

export const FILES = {
  'img/logo-icon.svg': file(ART.logo[1], '0 0 125 105', [125, 105]),
  'img/img_load.svg': poster(`<path transform="translate(100 183) scale(.8)" d="${MARK}" fill="${FAINT}"/>`),
  'img/img_broken.svg': poster(`<g transform="translate(94 169) scale(4.67)" fill="none" stroke="#4a4756" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10.5V6.5A2.5 2.5 0 0 0 17.5 4h-11A2.5 2.5 0 0 0 4 6.5v7M4 17v.5A2.5 2.5 0 0 0 6.5 20h11a2.5 2.5 0 0 0 2.5-2.5V14"/><path d="m4 13.5 3.5-3 4 3.5 3.5-3 5 3"/></g>`),
  'img/actor.svg': file(`<rect width="124" height="124" fill="${TILE}"/><g transform="translate(26 25) scale(3)" fill="none" stroke="#5b5868" stroke-width="1.5" stroke-linecap="round">${user}</g>`, '0 0 124 124', [124, 124]),
  'img/empty.svg': file(white(ART.sceneEmpty[1]), '0 0 220 140', [440, 280]),
  'img/ili/tv.svg': file(white(ART.sceneServer[1]), '0 0 220 140', [440, 280]), // «нужен TorrServer»
  'img/error.svg': glyph('alert', BOX, [184, 184]),
  'img/loader.svg': file(`<circle cx="50" cy="50" r="36" stroke="#fff" stroke-opacity=".16" stroke-width="7"/><path d="M50 14a36 36 0 0 1 36 36" stroke="${RED}" stroke-width="7" stroke-linecap="round"><animateTransform attributeName="transform" type="rotate" repeatCount="indefinite" dur=".9s" values="0 50 50;360 50 50" keyTimes="0;1"/></path>`, '0 0 100 100', [94, 94]),
  'icons/safari-pinned-tab.svg': file(`<path d="${MARK}" fill="#000"/>`, '0 -10 125 125', [512, 512]),

  'img/icons/add.svg': glyph('add'),
  'img/icons/check_dark.svg': file(symbol('check').replaceAll('currentColor', '#000').replace('"1.7"', '"2.8"'), BOX, [40, 40]),
  'img/icons/film.svg': glyph('movie'),
  'img/icons/more.svg': glyph('dots'),
  'img/icons/pulse.svg': glyph('pulse'),
  'img/icons/time.svg': glyph('time'),
  'img/icons/view.svg': glyph('view'),
  'img/icons/split.svg': file('<path d="M3 3v.01M3 17v.01M3 31v.01" stroke="#fff" stroke-opacity=".55" stroke-width="5" stroke-linecap="round"/>', '0 0 6 34', [6, 34]),

  'img/icons/keyboard/abc.svg': letters('M8 92 42 13l34 79M20 65h44M104 13v79h30a22 22 0 0 0 0-43h-30M104 13h26a18 18 0 0 1 0 36M256 26a38 40 0 1 0 0 53', 268, 105),
  'img/icons/keyboard/sym.svg': letters('M30 12 18 92M62 12 50 92M8 36h68M4 68h68M117 20v64M85 52h64M172 36h56M172 68h56', 235, 104),
  'img/icons/keyboard/space.svg': letters('M6 7v20a8 8 0 0 0 8 8h133a8 8 0 0 0 8-8V7', 161, 42),
  'img/icons/keyboard/bksp.svg': glyph('backspace', '2 4 19.5 16', [139, 114]),
  'img/icons/keyboard/enter.svg': glyph('enter', '2.5 3.5 19.5 16', [144, 118]),
  'img/icons/keyboard/lang.svg': glyph('globe', BOX, [106, 106]),
  'img/icons/keyboard/up.svg': glyph('shift', '2.5 2 19 20', [100, 105]),

  'img/icons/menu/bookmark.svg': glyph('bookmark'),
  'img/icons/menu/browse.svg': glyph('search'),
  'img/icons/menu/catalog.svg': glyph('catalog'),
  'img/icons/menu/home.svg': glyph('home'),
  'img/icons/menu/hourglass.svg': glyph('hourglass'),
  'img/icons/menu/info.svg': glyph('info'),
  'img/icons/menu/like.svg': glyph('heart'),
  'img/icons/menu/movie.svg': glyph('movie'),
  'img/icons/menu/settings.svg': glyph('settings'),
  'img/icons/menu/time.svg': glyph('time'),
  'img/icons/menu/tv.svg': glyph('tv'),

  'img/icons/player/next.svg': glyph('nextTrack'),
  'img/icons/player/pause.svg': glyph('pause'),
  'img/icons/player/play.svg': glyph('play'),
  'img/icons/player/playlist.svg': glyph('playlist'),
  'img/icons/player/prev.svg': glyph('prevTrack'),
  'img/icons/player/size.svg': glyph('fullscreen'),
  'img/icons/player/subs.svg': glyph('subs'),

  'img/icons/settings/more.svg': glyph('filter'),
  'img/icons/settings/panel.svg': glyph('layout'),
  'img/icons/settings/parser.svg': glyph('parser'),
  'img/icons/settings/player.svg': glyph('playRing'),
  'img/icons/settings/server.svg': glyph('server')
};
