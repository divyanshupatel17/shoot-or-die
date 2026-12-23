import en, { roasts as enRoasts, type Pack, type Roasts } from './lang/en';
import { store } from './store';

export const LANGS = { en: 'English', es: 'Español', pt: 'Português', fr: 'Français', de: 'Deutsch', hi: 'हिन्दी', ar: 'العربية', id: 'Indonesia', ja: '日本語', zh: '中文' } as const;
export type Lang = keyof typeof LANGS;
export type Word = keyof Pack;

// Each language is its own small file, fetched only when chosen.
const packs = import.meta.glob<{ default: Pack; roasts: Roasts }>(['./lang/*.ts', '!./lang/en.ts']);
let words: Pack = en, lines: Roasts = enRoasts, lang: Lang = 'en';

export const getLang = () => lang;
export const rtl = () => lang === 'ar';

export const guessLang = (): Lang => {
  if (store.lang in LANGS) return store.lang as Lang;
  for (const n of navigator.languages ?? []) { const l = n.slice(0, 2).toLowerCase(); if (l in LANGS) return l as Lang; }
  return 'en';
};

export async function setLang(l: Lang) {
  try {
    if (l === 'en') { words = en; lines = enRoasts; } else { const p = await packs[`./lang/${l}.ts`](); words = p.default; lines = p.roasts; }
    lang = l;
  } catch { /* offline before this language was ever loaded: keep the current one */ }
  document.documentElement.lang = lang;
  document.documentElement.dir = rtl() ? 'rtl' : 'ltr';
}

type Vars = Record<string, string | number>;
const fill = (s: string, v?: Vars) => (v ? s.replace(/\{(\w+)\}/g, (_, k: string) => String(v[k] ?? '')) : s);
export const t = (w: Word, v?: Vars) => fill(words[w], v);
export const roastLine = (kind: keyof Roasts, v: Vars) => { const a = lines[kind]; return fill(a[Math.floor(Math.random() * a.length)], v); };
