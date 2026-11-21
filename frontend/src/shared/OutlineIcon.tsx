import { memo } from 'react';

const paths = {
  person: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M3 21v-2a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v2Z',
  logout: 'M10 4H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h5 M15 16l5-4-5-4 M9 12h11',
  graduation: 'M2 8l10-5 10 5-10 5L2 8z M6 10v6c3 3 9 3 12 0v-6 M22 8v8',
  home: 'm2 10 10-8 10 8 M5 9v12h5v-7h4v7h5V9',
  folder: 'M3 6a2 2 0 0 1 2-2h4l2.5 3H19a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z',
  tasks: 'M16 4h3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h3 M8 3h8v4H8z M8 14l3 3 5-5',
  check: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M8 12l3 3 5-6',
  users: 'M15 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M2 21v-2a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v2Z M18 4a3 3 0 0 1 0 6 M20 14a4 4 0 0 1 3 4v2',
  sparkle: 'M10 3l2.2 5.8 5.8 2.2-5.8 2.2L10 19l-2.2-5.8L2 11l5.8-2.2L10 3Z M19 2v5 M16.5 4.5h5 M19 15v6 M16 18h6',
  settings: 'm10 2-.7 3-2 .9-2.8-1.4-2 3.5 2.2 2.1v2.3l-2.2 2.1 2 3.5 2.8-1.4 2 .9.7 3h4l.7-3 2-.9 2.8 1.4 2-3.5-2.2-2.1v-2.3l2.2-2.1-2-3.5-2.8 1.4-2-.9L14 2z M15 11.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  search: 'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z M16 16l5 5',
  upload: 'M12 16V3 M7 8l5-5 5 5 M3 14v6a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-6',
  arrow: 'M4 12h15 M14 7l5 5-5 5',
  plus: 'M12 4v16 M4 12h16',
  close: 'M6 6l12 12 M18 6 6 18',
  send: 'M22 2 9 15 M22 2l-7 20-6-7-7-6Z',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M12 6v6l4 3',
  chevron: 'm9 5 7 7-7 7',
  down: 'm6 9 6 6 6-6',
  grid: 'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
  list: 'M4 6h16 M4 12h16 M4 18h16',
  storage: 'M22 6a10 4 0 1 1-20 0 10 4 0 0 1 20 0Z M2 6v12a10 4 0 0 0 20 0V6 M2 12a10 4 0 0 0 20 0',
  bolt: 'm13 2-9 12h7l-1 8 10-12h-7l1-8z',
  link: 'M10 13a4 4 0 0 0 6 .4l4-4a4 4 0 0 0-5.6-5.6l-2 2 M14 11a4 4 0 0 0-6-.4l-4 4a4 4 0 0 0 5.6 5.6l2-2',
  trash: 'M3 6h18 M10 6V3h4v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7',
  test: 'M8 6h12 M8 12h12 M8 18h12 M4 6h.1 M4 12h.1 M4 18h.1',
  pdf: 'M4 17c-4 6 4 3 8-8 2-6-2-8-2-2 .1 5 5 9 9 9 4 0 4-3 0-3-5 0-12 2-15 4z',
  pencil: 'm15 4 5 5 M4 19l1-5L17 2l5 5-12 12-6 1z M3 22h19',
  layers: 'm2 8 10-5 10 5-10 5L2 8Z M2 12l10 5 10-5 M2 16l10 5 10-5',
  calendar: 'M6 2v4 M18 2v4 M3 9h18 M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z',
  document: 'M6 2h8l5 5v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z M14 2v6h5 M8 13h7 M8 17h7',
  file: 'M6 2h9l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z M15 2v6h6',
  arrowLeft: 'M20 12H5 M10 7l-5 5 5 5',
  chevronLeft: 'm15 5-7 7 7 7',
  zoomOut: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z M15 15l5 5 M7 10h6',
  zoomIn: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z M15 15l5 5 M7 10h6 M10 7v6',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M12 11v6 M12 7h.01',
  chart: 'M3 12h4v9H3z M10 7h4v14h-4z M17 3h4v18h-4z',
  book: 'M12 6v15 M12 6C9 3 5 3 2 4v15c4-1 7 0 10 2 3-2 6-3 10-2V4c-3-1-7-1-10 2Z',
  screen: 'M4 5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z M8 21h8 M12 17v4',
  transform: 'M3 7h17m-4-4 4 4-4 4M21 17H4m4-4-4 4 4 4',
  folderPlus: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10H3V7Zm9 3v6m-3-3h6',
  copy: 'M8 8h13v13H8zM16 4V3H3v13h1',
  tick: 'm3 13 6 6 12-13',
  up: 'M12 20V4 M5 11l7-7 7 7',
  download: 'M12 3v13 M7 11l5 5 5-5 M3 16v4h18v-4',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0z M5 11a7 7 0 0 0 14 0 M12 18v4 M9 22h6',
  mail: 'M3 6h18v12H3z M3 7l9 7 9-7',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3 M6 11h12v9H6z',
  eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6S2 12 2 12z M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  clip: 'M9 15l7-7a2 2 0 0 1 3 3l-9 9a4 4 0 0 1-6-6l10-10a5 5 0 0 1 7 7',
  grip: 'M9 5h.1 M15 5h.1 M9 12h.1 M15 12h.1 M9 19h.1 M15 19h.1',
  more: 'M5 12h.1 M12 12h.1 M19 12h.1',
} as const;

export type OutlineName = keyof typeof paths;

export const OutlineIcon = memo(function OutlineIcon({ name, size = 24, className }: {
  name: OutlineName;
  size?: number;
  className?: string | undefined;
}) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  );
});
