type IconNode = [tag: string, attrs: Record<string, string>];

const LUCIDE_ICONS: Record<string, IconNode[]> = {
  panelRight: [
    ['rect', { x: '3', y: '4', width: '18', height: '16', rx: '2' }],
    ['path', { d: 'M15 4v16' }],
  ],
  locateFixed: [
    ['circle', { cx: '12', cy: '12', r: '7' }],
    ['circle', { cx: '12', cy: '12', r: '2' }],
    ['path', { d: 'M12 2v3m0 14v3M2 12h3m14 0h3' }],
  ],
  ellipsis: [
    ['circle', { cx: '5', cy: '12', r: '1' }],
    ['circle', { cx: '12', cy: '12', r: '1' }],
    ['circle', { cx: '19', cy: '12', r: '1' }],
  ],
  focus: [
    ['path', { d: 'M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m13-5v3a2 2 0 0 1-2 2h-3' }],
    ['circle', { cx: '12', cy: '12', r: '3' }],
  ],
  rotateCcw: [['path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5' }]],
  repeat: [['path', { d: 'm17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3' }]],
  pause: [['path', { d: 'M8 5v14M16 5v14' }]],
  history: [['path', { d: 'M3 12a9 9 0 1 0 3-6.7L3 8m0-5v5h5m4 0v5l3 2' }]],
  bookmark: [['path', { d: 'm19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z' }]],
  mic: [
    ['rect', { x: '9', y: '2', width: '6', height: '13', rx: '3' }],
    ['path', { d: 'M5 10v2a7 7 0 0 0 14 0v-2M12 19v3' }],
  ],
  audioLines: [['path', { d: 'M2 10v4m4-7v10m4-14v18m4-13v8m4-11v14m4-9v4' }]],
  bookOpen: [
    ['path', { d: 'M12 5v16' }],
    [
      'path',
      {
        d: 'M20.001 19A2 2 0 0022 17V5a2 2 0 00-1.999-2L16 3.002A5 5 0 0012 5a5 5 0 00-4-2H4a2 2 0 00-2 2v12a2 2 0 001.999 2H8a5 5 0 014 2 5 5 0 014-2z',
      },
    ],
  ],
  settings: [
    [
      'path',
      {
        d: 'M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915',
      },
    ],
    ['circle', { cx: '12', cy: '12', r: '3' }],
  ],
  x: [
    ['path', { d: 'M18 6 6 18' }],
    ['path', { d: 'm6 6 12 12' }],
  ],
  heart: [
    [
      'path',
      {
        d: 'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5',
      },
    ],
  ],
  refreshCw: [
    ['path', { d: 'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8' }],
    ['path', { d: 'M21 3v5h-5' }],
    ['path', { d: 'M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16' }],
    ['path', { d: 'M8 16H3v5' }],
  ],
  chevronDown: [['path', { d: 'm6 9 6 6 6-6' }]],
  play: [['path', { d: 'M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z' }]],
  copy: [
    ['rect', { width: '14', height: '14', x: '8', y: '8', rx: '2', ry: '2' }],
    ['path', { d: 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2' }],
  ],
  pencil: [
    [
      'path',
      {
        d: 'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z',
      },
    ],
    ['path', { d: 'm15 5 4 4' }],
  ],
  externalLink: [
    ['path', { d: 'M15 3h6v6' }],
    ['path', { d: 'M10 14 21 3' }],
    ['path', { d: 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6' }],
  ],
  volume2: [
    [
      'path',
      {
        d: 'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z',
      },
    ],
    ['path', { d: 'M16 9a5 5 0 0 1 0 6' }],
    ['path', { d: 'M19.364 18.364a9 9 0 0 0 0-12.728' }],
  ],
};
Object.assign(LUCIDE_ICONS, {
  slidersHorizontal: [['path', { d: 'M3 4h4m4 0h10M7 2v4M3 12h12m4 0h2m-6-2v4M3 20h6m4 0h8M9 18v4' }]],
  languages: [['path', { d: 'M2 5h12M7 2h1v3m3 0c-1 6-4 10-9 12M5 8c1 3 3 5 6 7m1 7 5-12 5 12m-8-4h6' }]],
  eye: [
    ['path', { d: 'M2 12s3-7 10-7 10 7 10 7-3 7-10 7S2 12 2 12' }],
    ['circle', { cx: '12', cy: '12', r: '3' }],
  ],
  lightbulb: [['path', { d: 'M9 18h6m-5 4h4M9 14c0-2-4-3-4-7a7 7 0 0 1 14 0c0 4-4 5-4 7Z' }]],
  keyboard: [
    ['rect', { x: '2', y: '4', width: '20', height: '16', rx: '2' }],
    ['path', { d: 'M6 8h.1M10 8h.1M14 8h.1M18 8h.1M6 12h.1M10 12h.1M14 12h.1M18 12h.1M8 16h8' }],
  ],
  plus: [['path', { d: 'M5 12h14M12 5v14' }]],
  trash2: [['path', { d: 'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v5M14 11v5' }]],
  folderInput: [
    ['path', { d: 'M12 11H3m3-3-3 3 3 3' }],
    ['path', { d: 'M12 3h-2L8 5H4a2 2 0 0 0-2 2v2M2 16v3a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-7z' }],
  ],
  download: [
    ['path', { d: 'M12 3v12m-4-4 4 4 4-4' }],
    ['path', { d: 'M4 17v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3' }],
  ],
  search: [
    ['circle', { cx: '11', cy: '11', r: '8' }],
    ['path', { d: 'm21 21-4.3-4.3' }],
  ],
  square: [['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2' }]],
  squareCheck: [
    ['rect', { x: '3', y: '3', width: '18', height: '18', rx: '2' }],
    ['path', { d: 'm9 12 2 2 4-4' }],
  ],
  ellipsisVertical: [
    ['circle', { cx: '12', cy: '5', r: '1' }],
    ['circle', { cx: '12', cy: '12', r: '1' }],
    ['circle', { cx: '12', cy: '19', r: '1' }],
  ],
  graduationCap: [
    ['path', { d: 'M22 10 12 5 2 10l10 5 10-5v6' }],
    ['path', { d: 'M6 12v5c3 3 9 3 12 0v-5' }],
  ],
  highlighter: [
    ['path', { d: 'm9 11-6 6v3h3l6-6' }],
    ['path', { d: 'm8 12 4 4 8-8a2.8 2.8 0 0 0-4-4z' }],
    ['path', { d: 'M2 22h20' }],
  ],
  globe: [
    ['circle', { cx: '12', cy: '12', r: '10' }],
    ['path', { d: 'M2 12h20M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20' }],
  ],
  user: [
    ['circle', { cx: '12', cy: '8', r: '4' }],
    ['path', { d: 'M5 21a7 7 0 0 1 14 0' }],
  ],
  bot: [
    ['rect', { x: '3', y: '8', width: '18', height: '12', rx: '2' }],
    ['path', { d: 'M12 8V4H9M8 14h.01M16 14h.01M9 17h6' }],
  ],
  palette: [
    ['path', { d: 'M12 22a10 10 0 1 1 10-10c0 2-1 3-3 3h-2a2 2 0 0 0-2 2c0 1 .5 1.5.5 2.5S14 22 12 22z' }],
    ['path', { d: 'M7.5 10h.01M10 6.5h.01M14 6.5h.01M17 10h.01' }],
  ],
  chevronRight: [['path', { d: 'm9 18 6-6-6-6' }]],
  chevronLeft: [['path', { d: 'm15 18-6-6 6-6' }]],
  link: [
    ['path', { d: 'M10 13a5 5 0 0 0 7.1.5l3-3a5 5 0 0 0-7.1-7.1l-1.7 1.7' }],
    ['path', { d: 'M14 11a5 5 0 0 0-7.1-.5l-3 3a5 5 0 0 0 7.1 7.1l1.7-1.7' }],
  ],
});
export function lucideIcon(name: string, label = '') {
  const nodes = LUCIDE_ICONS[name];
  if (!nodes) return '';
  const title = label ? '<title>' + label + '</title>' : '';
  const content = nodes
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([key, value]) => key + "='" + value + "'")
          .join(' ') +
        '></' +
        tag +
        '>',
    )
    .join('');
  return (
    '<svg class="icon" aria-hidden="' +
    (label ? 'false' : 'true') +
    '" ' +
    (label ? 'role="img" aria-label="' + label + '"' : '') +
    ' viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
    title +
    content +
    '</svg>'
  );
}
export function renderLucideIcons(root: ParentNode = document) {
  root.querySelectorAll('[data-lucide]').forEach((element) => {
    const name = (element as HTMLElement).dataset.lucide || '';
    const label = element.getAttribute('aria-label') || '';
    element.innerHTML = lucideIcon(name, label);
  });
}
