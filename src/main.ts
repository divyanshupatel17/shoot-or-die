import '@fontsource/teko/500.css';
import '@fontsource/teko/600.css';
import '@fontsource/mukta/400.css';
import '@fontsource/mukta/600.css';
import './ui/app.css';
import './ui/hud.css';
import './shell'; // listens for the install offer from the first moment
import { guessLang, setLang, t } from './i18n';
import { fetchBytes, Loader } from './ui/loader';

const BASE = import.meta.env.BASE_URL;

async function boot() {
  const loader = new Loader();
  loader.open();
  await setLang(guessLang());
  loader.label(t('loading'));
  const got = [0, 0, 0];
  const part = (i: number, f: number) => { got[i] = f; loader.set(got[0] * 30 + got[1] * 40 + got[2] * 22); };
  const [app, street, voices] = await Promise.all([
    import('./app').then((m) => { part(0, 1); return m; }),
    fetchBytes(`${BASE}img/street.jpg`, (f) => part(1, f)),
    fetchBytes(`${BASE}voice/voices.mp3`, (f) => part(2, f)).catch(() => null), // playable without voices
    document.fonts.load('600 40px Teko').catch(() => null),
  ]);
  loader.set(94, 99);
  await app.start(loader, street, voices);
  // Offline play. The public page has no slash at the end (/shoot-or-die), so the scope must not have one either.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register(`${BASE}sw.js`, { scope: BASE.replace(/(.)\/$/, '$1') }).catch((e) => console.warn('No offline play', e));
}

boot().catch((e: unknown) => {
  console.error(e);
  const p = document.querySelector('#load p')!;
  p.textContent = `Could not start: ${e instanceof Error ? e.message : String(e)}`;
});
