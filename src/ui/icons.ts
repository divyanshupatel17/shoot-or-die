const svg = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">${d}</svg>`;
export const ICON = {
  fire: svg('<path d="M9 21V10c0-4 1.4-6.4 3-8 1.6 1.6 3 4 3 8v11z" fill="currentColor" stroke="none"/><path d="M8 22h8" stroke-width="2.4"/>'),
  scope: svg('<circle cx="12" cy="12" r="7.5"/><path d="M12 1.5v7M12 15.5v7M1.5 12h7M15.5 12h7"/>'),
  reload: svg('<path d="M19.5 12a7.5 7.5 0 1 1-2.3-5.4"/><path d="M19.8 2.6v4.6h-4.6"/><path d="M10.3 15.5v-5l1.7-2 1.7 2v5z" fill="currentColor" stroke="none"/>'),
  heal: svg('<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M12 10.5v6M9 13.5h6"/>'),
  pause: svg('<path d="M8 5v14M16 5v14" stroke-width="3.4"/>'),
  share: svg('<path d="M12 15V3M7.500 7.500 12 3l4.500 4.500"/><path d="M5 12v8h14v-8"/>'),
  expand: svg('<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" stroke-width="2.4"/>'),
  shrink: svg('<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5" stroke-width="2.4"/>'),
  install: svg('<path d="M12 3v11M7.500 9.800 12 14.300l4.500-4.500" stroke-width="2.4"/><path d="M4 15v5h16v-5" stroke-width="2.4"/>'),
  gear: svg('<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.600"/><circle cx="8" cy="17" r="2.600"/>'),
  back: svg('<path d="M15 4 7 12l8 8" stroke-width="2.600"/>'),
  home: svg('<path d="M3.500 11 12 3.500 20.500 11"/><path d="M6 9.500V20h12V9.500"/>'),
  flame: svg('<path d="M12 2.500c.6 4 5.500 5.700 5.500 11a5.500 5.500 0 0 1-11 0c0-2.300 1.100-3.600 2.200-4.700.3 1.700 1 2.500 1.800 2.900C10.200 8.500 10.500 5 12 2.500z" fill="currentColor" stroke="none"/>'),
  w0: svg('<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.600"/>'),
  w1: svg('<path d="M5 21V10a7 7 0 0 1 14 0v11l-2.400-2-2.300 2-2.300-2-2.300 2-2.300-2z"/><path d="M9.500 10v1.500M14.500 10v1.500" stroke-width="2.600"/>'),
  w2: svg('<path d="m12 2.500 8.500 4.800v9.400L12 21.500l-8.500-4.800V7.300z"/><path d="m3.500 7.300 8.500 4.900 8.500-4.900M12 12.200v9.300"/>'),
  w3: svg('<path d="M12 2.500a8 8 0 0 0-8 8c0 3 1.500 4.700 3 5.700v3.300h10v-3.300c1.500-1 3-2.700 3-5.700a8 8 0 0 0-8-8z"/><path d="M10.200 19.500v-2.300M13.800 19.500v-2.300"/><circle cx="8.900" cy="11" r="1.500" fill="currentColor"/><path d="m13.600 9.600 3 2.800M16.600 9.600l-3 2.800"/>'),
  w4: svg('<path d="m12 2 2.300 4.300 4.600-1.900-.9 4.800 4.300 2.200-4.200 2.500 1.200 4.700-4.700-1.200L12 22l-2.600-4.600-4.700 1.200 1.200-4.700-4.200-2.500L6 9.200l-.9-4.800 4.600 1.900z"/>'),
};
export type IconName = keyof typeof ICON;
