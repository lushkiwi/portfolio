// Small shared helpers for the on-screen UI.

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const svg = (inner) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

export const ICONS = {
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4.5 20.5c.6-4 3.6-6 7.5-6s6.9 2 7.5 6"/>'),
  file: svg('<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v4h4"/><path d="M10 12.5h5M10 16.5h5"/>'),
  briefcase: svg('<rect x="3" y="7.5" width="18" height="12.5" rx="2.5"/><path d="M9 7.5V6a1.5 1.5 0 0 1 1.5-1.5h3A1.5 1.5 0 0 1 15 6v1.5"/><path d="M3 13h18"/>'),
  code: svg('<path d="M8 8l-4 4 4 4"/><path d="M16 8l4 4-4 4"/><path d="M13.5 5l-3 14"/>'),
  rocket: svg('<path d="M12 3c3 2 4.5 5.2 4.5 8.5 0 1.7-.4 3.2-1 4.5h-7c-.6-1.3-1-2.8-1-4.5C7.5 8.2 9 5 12 3z"/><circle cx="12" cy="10" r="1.7"/><path d="M8 14l-2.5 3 3 .2M16 14l2.5 3-3 .2M10.5 19.5L12 21l1.5-1.5"/>'),
  cube: svg('<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M4 7.5l8 4.5 8-4.5"/><path d="M12 12v9"/>'),
  spark: svg('<path d="M12 3l1.9 6.1L20 11l-6.1 1.9L12 19l-1.9-6.1L4 11l6.1-1.9z"/><path d="M19 3v3M17.5 4.5h3"/>'),
  mail: svg('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7.5l8.5 6 8.5-6"/>'),
  gba: svg('<rect x="2" y="6.5" width="20" height="11" rx="4"/><rect x="8" y="9" width="8" height="6" rx="1"/><path d="M4.6 12h2M5.6 11v2"/><path d="M17.6 11.2h.01M19.2 13h.01" stroke-width="2.4"/>'),
  nds: svg('<rect x="4" y="2.5" width="16" height="8.5" rx="1.8"/><rect x="4" y="13" width="16" height="8.5" rx="1.8"/><rect x="8" y="4.8" width="8" height="4" rx=".5"/><rect x="8.5" y="15.3" width="7" height="4" rx=".5"/><path d="M5.6 17.3h1.2M17.4 16.6h.01M17.4 18.2h.01"/>'),
  n3ds: svg('<rect x="2.5" y="2.5" width="19" height="8.8" rx="1.8"/><rect x="4" y="12.7" width="16" height="8.8" rx="1.8"/><rect x="6" y="4.6" width="12" height="4.6" rx=".5"/><rect x="8.6" y="14.6" width="6.8" height="4.8" rx=".5"/><circle cx="6.3" cy="15.9" r=".9"/><path d="M17.6 15.4h.01M17.6 18.4h.01"/>'),
  plane: svg('<path d="M21 4L3 11l6.5 2.5z"/><path d="M21 4l-8.5 16-3-6.5"/><path d="M9.5 13.5L21 4"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.8"/><path d="M12 2.5v2.7M12 18.8v2.7M2.5 12h2.7M18.8 12h2.7M5.3 5.3l1.9 1.9M16.8 16.8l1.9 1.9M5.3 18.7l1.9-1.9M16.8 7.2l1.9-1.9"/>'),
  pin: svg('<path d="M12 21s6.5-5.6 6.5-11A6.5 6.5 0 0 0 5.5 10c0 5.4 6.5 11 6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'),
  link: svg('<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'),
  download: svg('<path d="M12 4v11"/><path d="M7.5 11l4.5 4.5 4.5-4.5"/><path d="M5 20h14"/>'),
  back: svg('<path d="M14.5 6l-6 6 6 6"/>'),
  arrow: svg('<path d="M7 17L17 7"/><path d="M9 7h8v8"/>'),
  // project icons
  draft: svg('<path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6M16 16l4 4M19 21l2-2"/><path d="M14.5 6.5L18 3h3v3l-3.5 3.5"/><path d="M5 14l4 4M7 17l-3 3M3 19l2 2"/>'),
  cart: svg('<path d="M3 4h2.5l2.2 10.5a1.5 1.5 0 0 0 1.5 1.2h8.3a1.5 1.5 0 0 0 1.5-1.1L21 8H6.2"/><circle cx="9.5" cy="19.5" r="1.4"/><circle cx="17" cy="19.5" r="1.4"/>'),
  cloud: svg('<path d="M7.5 16H17A3.6 3.6 0 0 0 17.4 9 5.5 5.5 0 0 0 6.8 10.2 3 3 0 0 0 7.5 16z"/><path d="M8.5 19l-1 2M12.5 19l-1 2M16.5 19l-1 2"/>'),
  nodes: svg('<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="8.5" r="2.5"/><circle cx="10" cy="18" r="2.5"/><path d="M8.5 6.5l7 1.5M6.8 8.4l2.4 7.2M16.4 10.5l-4.8 5.6"/>'),
  // Draftdle: a row of guess tiles over the hidden one
  tiles: svg('<rect x="2.5" y="13" width="5.5" height="5.5" rx="1.2"/><rect x="9.25" y="13" width="5.5" height="5.5" rx="1.2"/><rect x="16" y="13" width="5.5" height="5.5" rx="1.2"/><rect x="7.5" y="3" width="9" height="7.5" rx="1.6"/><path d="M10.6 5.4c.3-.8 1-1.2 1.6-1.2.9 0 1.5.6 1.5 1.3 0 1-1.6 1.2-1.6 2.2"/><path d="M12.1 9.1h.01"/>'),
  // Clamshell: an open shell
  shell: svg('<path d="M3 13.5a9 9 0 0 1 18 0z"/><path d="M12 13.5V5.5M12 13.5L7.2 6.6M12 13.5l4.8-6.9M12 13.5L4.6 9.2M12 13.5l7.4-4.3"/><path d="M5 16.5c1.8 2.6 4.3 4 7 4s5.2-1.4 7-4"/>'),
  // Vision Game Agent: an eye on a pixel grid
  eye: svg('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><rect x="9.5" y="9.5" width="5" height="5" rx=".6"/><path d="M3 21h3M18 21h3M3 3h3M18 3h3"/>'),
  // quantdesk: candlesticks
  candles: svg('<path d="M6 3.5v3M6 15.5v4M12 6v2.5M12 17v3M18 3v3.5M18 13v3"/><rect x="4" y="6.5" width="4" height="9" rx=".8"/><rect x="10" y="8.5" width="4" height="8.5" rx=".8"/><rect x="16" y="6.5" width="4" height="6.5" rx=".8"/>'),
  // Prediction market bots: odds on a line chart
  odds: svg('<path d="M3 20.5h18"/><path d="M4 16.5l4.5-5 3.5 3 6.5-8"/><circle cx="18.5" cy="6.5" r="1.6"/><path d="M15 3.5h5.5V9"/>'),
  // Album Guesser: a record
  disc: svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.6"/><path d="M12 5.8a6.2 6.2 0 0 1 6.2 6.2M5.8 12A6.2 6.2 0 0 0 12 18.2"/>'),
  digit: svg('<rect x="3.5" y="3.5" width="17" height="17" rx="3.5"/><path d="M9 9.4c.4-1.6 1.6-2.4 3-2.4 1.7 0 2.9 1.1 2.9 2.6 0 2.4-3.6 4.4-5.9 7.4h6.2"/>'),
};

// Full-colour icons for the home menu's applet bar.
const art = (box, inner) => `<svg viewBox="${box}" aria-hidden="true">${inner}</svg>`;

// The home menu's folders, drawn like the handheld's own: a manila folder with
// its name written on the front, and the same folder opened (the first icon
// inside a folder, which closes it). Full colour, so not through svg() above.
export const folderIcon = (name) =>
  `<svg class="hm-fsvg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M8 11h15.5l5 5H56a3 3 0 0 1 3 3v33a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V14a3 3 0 0 1 3-3z" fill="#d49b2f"/>
    <rect x="10" y="19" width="44" height="17" rx="1.5" fill="#fffdf6"/>
    <path d="M5 26.5a3 3 0 0 1 3-3h48a3 3 0 0 1 3 3V52a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3z" fill="#f3c24f"/>
    <path d="M8 25.5h48" stroke="#fbe09a" stroke-width="1.6" stroke-linecap="round"/>
    <text x="32" y="44.5" text-anchor="middle" font-size="${name.length > 7 ? 9.5 : 11}" font-weight="900" fill="#80570f">${esc(name)}</text>
  </svg>`;
export const FOLDER_OPEN = `<svg class="hm-fsvg" viewBox="0 0 64 64" aria-hidden="true">
    <path d="M8 9h15.5l5 5H56a3 3 0 0 1 3 3v31H5V12a3 3 0 0 1 3-3z" fill="#d49b2f"/>
    <rect x="11" y="15" width="40" height="22" rx="1.5" fill="#fffdf6" transform="rotate(-5 31 26)"/>
    <rect x="14" y="18" width="40" height="20" rx="1.5" fill="#fff" transform="rotate(3 34 28)"/>
    <path d="M3.2 30h50.6a3 3 0 0 1 2.9 2.2l4.1 16A3 3 0 0 1 57.9 52H9.6a3 3 0 0 1-2.9-2.3L.3 33.7A3 3 0 0 1 3.2 30z" fill="#f3c24f"/>
    <path d="M4 32.5h49" stroke="#fbe09a" stroke-width="1.6" stroke-linecap="round"/>
  </svg>`;

export const APPLETS = {
  settings: art(
    '0 0 40 32',
    '<path d="M2.5 16 13 6l10.5 10h-2.7v10H5.2V16z" fill="#6f93bd"/><rect x="10.5" y="18" width="5" height="8" rx="1" fill="#fff"/>' +
      '<path d="M32.5 12.5a5.6 5.6 0 0 0-6.9 7l-6.1 6.1a2.3 2.3 0 0 0 3.3 3.3l6.1-6.1a5.6 5.6 0 0 0 7-6.9l-3.4 3.4-2.9-.7-.7-2.9z" fill="#6f93bd" stroke="#f2f2f0" stroke-width="1.3" stroke-linejoin="round"/>',
  ),
  pencil: art(
    '0 0 32 32',
    '<g transform="rotate(45 16 16)" stroke="#c9980f" stroke-width="1.7" stroke-linejoin="round">' +
      '<rect x="11.5" y="2" width="9" height="20" rx="1.5" fill="#f8d23c"/><path d="M11.5 22l4.5 8 4.5-8z" fill="#fff4c9"/>' +
      '<path d="M14.6 27.5 16 30l1.4-2.5z" fill="#7a5a00" stroke="none"/><path d="M11.5 6.5h9" fill="none"/><path d="M16 7v15" fill="none" stroke-width="1.2"/></g>',
  ),
  face: art(
    '0 0 32 32',
    '<rect x="4.5" y="4.5" width="23" height="23" rx="4.5" fill="#fff6e6" stroke="#f1a033" stroke-width="2.6"/>' +
      '<circle cx="12.2" cy="13.3" r="1.9" fill="#e78a1f"/><circle cx="19.8" cy="13.3" r="1.9" fill="#e78a1f"/>' +
      '<path d="M10.8 19c1.7 2.6 8.7 2.6 10.4 0" fill="none" stroke="#e78a1f" stroke-width="2.2" stroke-linecap="round"/>',
  ),
  bubble: art(
    '0 0 32 32',
    '<path d="M5.5 5h21A2.5 2.5 0 0 1 29 7.5v12a2.5 2.5 0 0 1-2.5 2.5H19l-4.5 5.5V22h-9A2.5 2.5 0 0 1 3 19.5v-12A2.5 2.5 0 0 1 5.5 5z" fill="#e8fbf5" stroke="#2fbf9d" stroke-width="2.6" stroke-linejoin="round"/>' +
      '<path d="M9 11h14M9 15.8h14" stroke="#2fbf9d" stroke-width="2.3" stroke-linecap="round"/>',
  ),
  globe: art(
    '0 0 32 32',
    '<circle cx="16" cy="16" r="12.5" fill="#3b8ee8" stroke="#2468bd" stroke-width="1.6"/>' +
      '<g fill="none" stroke="#fff" stroke-width="1.7"><path d="M3.5 16h25M16 3.5v25M6.5 9.2c5.4 2.7 13.6 2.7 19 0M6.5 22.8c5.4-2.7 13.6-2.7 19 0"/><ellipse cx="16" cy="16" rx="5.8" ry="12.5"/></g>',
  ),
  people: art(
    '0 0 32 32',
    '<g fill="#5bcb45" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"><circle cx="8.5" cy="12.5" r="4"/><path d="M2 28c0-6.5 3-9.5 6.5-9.5S15 21.5 15 28z"/>' +
      '<circle cx="23.5" cy="12.5" r="4"/><path d="M17 28c0-6.5 3-9.5 6.5-9.5S30 21.5 30 28z"/>' +
      '<circle cx="16" cy="10" r="4.8"/><path d="M8.5 29c0-7.5 3.5-11 7.5-11s7.5 3.5 7.5 11z"/></g>',
  ),
  zoomIn: art('0 0 20 20', '<rect x="3.5" y="3.5" width="13" height="13" rx="3" fill="#7f94b1"/>'),
  zoomOut: art(
    '0 0 20 20',
    '<g fill="#7f94b1"><rect x="3" y="3" width="6" height="6" rx="1.6"/><rect x="11" y="3" width="6" height="6" rx="1.6"/><rect x="3" y="11" width="6" height="6" rx="1.6"/><rect x="11" y="11" width="6" height="6" rx="1.6"/></g>',
  ),
  arrow: art('0 0 20 20', '<path d="M3 8h8V4l7 6-7 6v-4H3z" fill="#49c9a9"/>'),
};

// Filled brand glyphs for the social links, the same paths the owner uses on
// lolpredictor.pro/about. Keys match contact.links[].icon.
const glyph = (d) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${d}"/></svg>`;

export const SOCIAL = {
  linkedin: glyph('M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433c-1.144 0-2.063-.926-2.063-2.065 0-1.138.92-2.063 2.063-2.063 1.14 0 2.064.925 2.064 2.063 0 1.139-.925 2.065-2.064 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z'),
  github: glyph('M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297c0-6.627-5.373-12-12-12'),
  instagram: glyph('M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077'),
  tiktok: glyph('M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z'),
  x: glyph('M18.901 1.153h3.68l-8.04 9.19L24 22.846h-7.406l-5.8-7.584-6.638 7.584H.474l8.6-9.83L0 1.154h7.594l5.243 6.932ZM17.61 20.644h2.039L6.486 3.24H4.298Z'),
};

// when(t): a time as "just now", "5 min ago", "today, 3:04 PM", "Mar 2"…
export function when(t) {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  const d = new Date(t);
  const today = new Date();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === today.toDateString()) return `today, ${time}`;
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `yesterday, ${time}`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
}

// a steady colour per game, for its cartridge
export function gameHue(id) {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) % 360;
  return `hsl(${h} 42% 46%)`;
}
