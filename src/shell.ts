/** Getting rid of the browser's own bars: full screen, or opening the game from its own icon. */

interface InstallOffer extends Event { prompt(): Promise<void>; readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

const mode = (m: string) => matchMedia(`(display-mode: ${m})`).matches;
const nav = navigator as Navigator & { standalone?: boolean };

/** Opened from its icon, so there are no bars. Read once at the start: full screen looks the same later. */
export const installed = mode('standalone') || mode('fullscreen') || nav.standalone === true;
/** iPhones only allow this for videos, so there the icon is the only way. */
export const canFull = !installed && document.fullscreenEnabled === true && 'requestFullscreen' in document.documentElement;
export const isFull = () => !!document.fullscreenElement;

/** Must be called straight from a tap. */
export async function setFull(on: boolean) {
  if (!canFull || on === isFull()) return;
  try { await (on ? document.documentElement.requestFullscreen({ navigationUI: 'hide' }) : document.exitFullscreen()); } catch { /* refused: the button stays */ }
}

const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const phone = ios || matchMedia('(pointer: coarse)').matches;
let offer: InstallOffer | null = null, added = false, changed = () => {};

// The browser makes this offer once, often before the menu is on screen.
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); offer = e as InstallOffer; changed(); });
addEventListener('appinstalled', () => { offer = null; added = true; changed(); });

export const onInstallChange = (f: () => void) => { changed = f; };
export const canInstall = () => !installed && !added && (phone || !!offer);

/** Shows the browser's own install window, or says which steps the player has to do by hand. */
export async function install(): Promise<'asked' | 'ios' | 'menu'> {
  if (!offer) return ios ? 'ios' : 'menu';
  const o = offer;
  offer = null; // each offer works once
  await o.prompt();
  return 'asked';
}
