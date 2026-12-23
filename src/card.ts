import type { Result } from './engine';
import { rtl, t } from './i18n';
import { accuracy } from './roast';
import { daily } from './store';
import { WEAPONS } from './weapons';

const W = 1080, H = 1350, M = 72, INK = '#17130a', SUN = '#f6b40e', RED = '#ff4b2b';

const load = (src: string) => new Promise<HTMLImageElement | null>((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });

function wrap(c: CanvasRenderingContext2D, text: string, width: number) {
  // Japanese and Chinese have no spaces, so they may break anywhere.
  const parts = /[\u3040-\u30ff\u4e00-\u9fff]/.test(text) ? [...text] : text.split(/(?<= )/), lines: string[] = [];
  let line = '';
  for (const p of parts) {
    if (line && c.measureText(line + p).width > width) { lines.push(line.trim()); line = p; } else line += p;
  }
  return [...lines, line.trim()];
}

/** Draws the score card: this is both the end screen and the picture people share. */
export async function drawCard(canvas: HTMLCanvasElement, r: Result, roast: string, o: { best: boolean; rival?: { name: string; kills: number } }) {
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!, flip = rtl(), x0 = flip ? W - M : M, x1 = flip ? M : W - M;
  const start: CanvasTextAlign = flip ? 'right' : 'left', end: CanvasTextAlign = flip ? 'left' : 'right';
  const gun = await load(`${import.meta.env.BASE_URL}img/gun-${WEAPONS[r.gun].id}.webp`);
  const text = (s: string, x: number, y: number, size: number, o: { weight?: number; colour?: string; align?: CanvasTextAlign; fit?: number } = {}) => {
    c.textAlign = o.align ?? start;
    c.fillStyle = o.colour ?? INK;
    c.font = `${o.weight ?? 600} ${size}px Teko, Mukta, sans-serif`;
    if (o.fit) while (c.measureText(s).width > o.fit && size > 30) c.font = `${o.weight ?? 600} ${(size -= 4)}px Teko, Mukta, sans-serif`;
    c.fillText(s, x, y);
    return c.measureText(s).width;
  };
  c.direction = flip ? 'rtl' : 'ltr';
  c.fillStyle = SUN;
  c.fillRect(0, 0, W, H);
  for (let y = 0; y < 2; y++) for (let x = 0; x < 30; x++) if ((x + y) % 2) { c.fillStyle = INK; c.fillRect(x * 36, y * 36, 36, 36); }
  text('SHOOT OR DIE', x0, 164, 84);
  text(r.daily ? `${t('today')} ${daily().number}` : t(`w${r.world}` as 'w0'), x1, 164, 64, { align: end, weight: 500, fit: 430 });

  const vs = r.play === 'friend' && o.rival, score = vs ? `${r.kills}:${o.rival!.kills}` : r.score.toLocaleString('en');
  const stamp = o.best && !vs;
  text(score, x0, stamp ? 500 : 492, stamp ? (score.length > 5 ? 296 : 330) : 400, { fit: W - M * 2 });
  if (vs) text(`vs ${o.rival!.name}`, x1, 224, 56, { align: end, weight: 500, fit: 430 });
  if (stamp) {
    // A rubber stamp, pressed on slightly crooked.
    c.save();
    c.font = '600 76px Teko, Mukta, sans-serif';
    const w = Math.min(380, c.measureText(t('newBest')).width + 52);
    c.translate(flip ? M + w / 2 : W - M - w / 2, 236);
    c.rotate(-0.07);
    c.fillStyle = RED;
    c.fillRect(-w / 2, -50, w, 100);
    text(t('newBest'), 0, 27, 76, { colour: '#fff', align: 'center', fit: 350 });
    c.restore();
  }
  c.font = '500 112px Teko, Mukta, sans-serif';
  let size = 112, lines = wrap(c, roast, W - M * 2);
  while (lines.length * size > 262 && size > 54) { size -= 6; c.font = `500 ${size}px Teko, Mukta, sans-serif`; lines = wrap(c, roast, W - M * 2); }
  lines.forEach((l, i) => text(l, x0, 540 + size * 0.86 + i * size * 0.92, size, { weight: 500 }));

  // What happened when: one square per six seconds.
  const y = 868, s = (W - M * 2 - 9 * 12) / 10;
  r.grid.forEach((v, i) => {
    c.fillStyle = v === 2 ? RED : v === 1 ? '#1d8f4e' : INK;
    c.fillRect(flip ? W - M - (i + 1) * s - i * 12 : M + i * (s + 12), y, s, s);
  });
  const cells: [string, string][] = [[String(r.kills), t('kills')], [`${accuracy(r)}%`, t('accuracy')], [String(r.heads), t('heads')], [`x${r.combo}`, t('combo')]];
  cells.forEach(([n, l], i) => {
    const w = (W - M * 2) / 4, x = flip ? W - M - i * w : M + i * w;
    text(n, x, 1066, 104, { fit: w - 12 });
    text(l, x, 1114, 46, { weight: 500, fit: w - 16 });
  });
  c.fillStyle = INK;
  c.fillRect(0, 1160, W, H - 1160);
  text(t('beatMe'), x0, 1282, 116, { colour: SUN, fit: 520 });
  if (gun) {
    // The gun as a flat shape, pointing off the card.
    const g = new OffscreenCanvas(gun.width, gun.height), k = g.getContext('2d')!;
    k.drawImage(gun, 0, 0);
    k.globalCompositeOperation = 'source-in';
    k.fillStyle = '#fff';
    k.fillRect(0, 0, g.width, g.height);
    const gw = 470, gh = (gw * gun.height) / gun.width;
    c.drawImage(g, flip ? M - 20 : W - M - gw + 20, 1256 - gh / 2, gw, gh);
  }
}

export const gridText = (g: number[]) => g.map((v) => (v === 2 ? '🟥' : v === 1 ? '🟩' : '⬛')).join('');

/** Opens the phone's share sheet with the picture; elsewhere saves the picture and copies the text. */
export async function share(text: string, url: string, picture?: Blob | null): Promise<'shared' | 'copied' | 'cancelled'> {
  const files = picture ? [new File([picture], 'shoot-or-die.png', { type: 'image/png' })] : [];
  try {
    if (files.length && navigator.canShare?.({ files })) { await navigator.share({ files, text: `${text}\n${url}` }); return 'shared'; }
    if (navigator.share) { await navigator.share({ text, url }); return 'shared'; }
  } catch (e) { if ((e as DOMException).name === 'AbortError') return 'cancelled'; }
  await navigator.clipboard?.writeText(`${text}\n${url}`).catch(() => {});
  if (picture) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(picture);
    a.download = 'shoot-or-die.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return 'copied';
}
