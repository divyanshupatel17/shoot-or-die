import type { Enemy, Engine, Person } from '../engine';
import { clamp } from '../geom';
import { t } from '../i18n';
import type { World } from '../render/look';
import { canFull, isFull } from '../shell';
import { store, type Layout } from '../store';
import { WEAPONS } from '../weapons';
import { ICON } from './icons';

const RETICLE = '<svg viewBox="-100 -100 200 200" aria-hidden="true"><g stroke="#0a0a0a"><path d="M-91 0h52M39 0h52M0 91V39" stroke-width="2.6"/><path d="M-39 0h31M8 0h31M0 39V8M0-91v83" stroke-width=".7"/><path d="M-7 14H7M-5 22H5M-4 30H4" stroke-width=".7"/></g><path d="M0 0-4.5 7M0 0 4.5 7" stroke="#ff3118" stroke-width="1.5" fill="none"/></svg>';

interface Tag { root: HTMLElement; hp: HTMLElement; aim: HTMLElement; name: HTMLElement; text: string }

/** Buttons and readouts over the picture. Only touches the page when something changed. */
export class Hud {
  private el: Record<string, HTMLElement> = {};
  private tags: Tag[] = [];
  private slots: HTMLElement[] = [];
  private movable: HTMLElement[];
  private seen = new Map<string, unknown>();
  private tick = 0;
  private held = new Map<number, HTMLElement>();
  private editing: ((k: string | null) => void) | null = null;
  selected: string | null = null;
  onPause: () => void = () => {};
  onFull: () => void = () => {};

  constructor(readonly root: HTMLElement, private g: Engine) {
    root.classList.add('rs');
    const b = (k: string, icon: string, label: string) => `<button type="button" class="b ${k}" data-k="${k}" data-do="${k}" aria-label="${label}">${icon}</button>`;
    root.innerHTML = `
      <div data-r="tags"></div>
      <div class="lens">${RETICLE}</div>
      <div class="cross" data-r="cross"><i></i><i></i><i></i><i></i></div>
      <svg class="mark" data-r="mark" viewBox="-10 -10 20 20" stroke-width="1.7" aria-hidden="true"><path d="M-8-8l4.5 4.5M8-8 3.5-3.5M-8 8l4.5-4.5M8 8 3.5 3.5"/></svg>
      <svg class="arc" data-r="arc" viewBox="-50 -50 100 100" aria-hidden="true"><path d="M-19-43.5A47.5 47.5 0 0 1 19-43.5" stroke="#ff3a1c" stroke-width="4.5" fill="none"/></svg>
      <canvas class="compass" data-r="compass"></canvas><canvas class="radar" data-k="radar" data-r="radar"></canvas>
      <div class="stat" data-k="stat"><span class="t clock" data-r="clock"></span><span class="t score" data-r="score"></span></div>
      <div class="t combo" data-r="combo"></div>
      ${b('pause', ICON.pause, 'Pause')}${b('world', '', 'World')}${canFull ? b('full', ICON.expand, 'Full screen') : ''}
      ${b('fire2', ICON.fire, 'Fire, left')}${b('heal', `${ICON.heal}<span class="t count" data-r="kits"></span>`, 'Heal')}
      ${b('reload', ICON.reload, 'Reload')}${b('fire', ICON.fire, 'Fire')}${b('scope', ICON.scope, 'Scope')}
      <div class="chips" data-k="chips" data-r="chips"></div>
      <div class="slots" data-k="slots">${WEAPONS.map((w, i) => `<button type="button" class="slot" data-do="gun" data-i="${i}" aria-label="${w.name}"><img src="${import.meta.env.BASE_URL}img/gun-${w.id}.webp" alt=""><span class="t n">${w.name}</span><span class="t"></span></button>`).join('')}</div>
      <div class="hp" data-k="hp" data-r="hp"><i></i></div>
      <div class="t msg" data-r="msg"></div><div class="t big" data-r="big"></div>`;
    root.querySelectorAll<HTMLElement>('[data-r]').forEach((e) => (this.el[e.dataset.r!] = e));
    this.slots = [...root.querySelectorAll<HTMLElement>('.slot')];
    this.movable = [...root.querySelectorAll<HTMLElement>('[data-k]')];
    this.bind();
    this.bars();
    new ResizeObserver(() => this.place()).observe(root);
  }

  // ---- event feedback ----

  hit(n: number, head: boolean) {
    this.el.mark.classList.remove('kill');
    this.replay(this.el.mark);
    this.pop(String(n), head ? 'dmg head' : 'dmg', 700);
  }

  kill(combo: number, bonus: number) {
    this.el.mark.classList.add('kill');
    if (bonus) this.pop(`+${bonus.toFixed(1)}`, 'bonus', 900);
    if (combo < 2) return;
    this.el.combo.textContent = `x${combo}`;
    this.replay(this.el.combo);
  }

  hurt(angle: number | null) {
    if (angle === null) return;
    this.el.arc.style.rotate = `${angle}rad`;
    this.replay(this.el.arc);
  }

  private pop(text: string, cls: string, ms: number) {
    const d = document.createElement('div');
    d.className = `t ${cls}`;
    d.textContent = text;
    if (cls.startsWith('dmg')) d.style.left = `${53 + Math.random() * 4}%`;
    this.root.append(d);
    setTimeout(() => d.remove(), ms);
  }

  private replay(e: HTMLElement) {
    e.classList.remove('go');
    void e.offsetWidth;
    e.classList.add('go');
  }

  /** Forget cached values so everything is written again, e.g. after a language change. */
  refresh() {
    this.seen.clear();
    for (const x of this.tags) x.text = '';
  }

  // ---- moving and resizing buttons ----

  private get layout(): Layout { return store.layouts[this.root.clientWidth > this.root.clientHeight ? 'wide' : 'tall']; }

  /** Puts moved buttons where the player left them; the rest keep their place from the stylesheet. */
  place() {
    const l = this.layout;
    for (const e of this.movable) {
      const p = l[e.dataset.k!];
      e.style.cssText = p ? `left:${p.x * 100}%;top:${p.y * 100}%;right:auto;bottom:auto;transform:translate(-50%,-50%) scale(${p.s})` : '';
    }
  }

  /** The full-screen button is only there while the browser's bars are, or while buttons are being moved. */
  bars() {
    const e = this.root.querySelector<HTMLElement>('.full');
    if (e) e.hidden = isFull() && !this.editing;
  }

  edit(onSelect: ((k: string | null) => void) | null) {
    this.editing = onSelect;
    this.bars();
    this.root.classList.toggle('edit', !!onSelect);
    this.select(null);
    this.update();
  }

  private select(k: string | null) {
    this.selected = k;
    for (const e of this.movable) e.classList.toggle('sel', e.dataset.k === k);
    this.editing?.(k);
  }

  private spot(k: string) {
    const l = this.layout;
    if (!l[k]) {
      const r = this.movable.find((e) => e.dataset.k === k)!.getBoundingClientRect(), o = this.root.getBoundingClientRect();
      l[k] = { x: (r.left + r.width / 2 - o.left) / o.width, y: (r.top + r.height / 2 - o.top) / o.height, s: 1 };
    }
    return l[k];
  }

  get size() { return this.selected ? (this.layout[this.selected]?.s ?? 1) : 1; }
  resize(s: number) { if (this.selected) { this.spot(this.selected).s = s; this.place(); } }

  resetLayout() {
    const l = this.layout;
    for (const k of Object.keys(l)) delete l[k];
    this.place();
    this.select(null);
  }

  mirror() {
    for (const e of this.movable) if (e.dataset.k !== 'slots' && e.dataset.k !== 'hp') { const p = this.spot(e.dataset.k!); p.x = 1 - p.x; }
    this.place();
  }

  // ---- input ----

  private act(name: string, i: number) {
    const g = this.g;
    if (name === 'scope') g.toggleAim();
    else if (name === 'reload') g.reload();
    else if (name === 'heal') g.heal();
    else if (name === 'world') { g.setWorld(((g.world + 1) % 5) as World); }
    else if (name === 'gun') g.setGun(i);
    else if (name === 'sight') g.setSight(i);
    else if (name === 'pause') this.onPause();
    else if (name === 'full') this.onFull();
  }

  private bind() {
    const { root, g } = this;
    // Every finger that may steer. A thumb on Fire is one of them, so it never blocks the other thumb.
    const drags = new Map<number, { x: number; y: number; k?: string }>();
    const syncFire = () => { g.firing = g.live && [...this.held.values()].some((e) => e.dataset.do!.startsWith('fire')); };
    root.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { root.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ }
      if (this.editing) {
        const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k ?? null;
        this.select(k);
        if (k) { this.spot(k); drags.set(e.pointerId, { x: e.clientX, y: e.clientY, k }); }
        return;
      }
      const b = (e.target as Element).closest<HTMLElement>('[data-do]');
      if (b) {
        b.classList.add('press');
        this.held.set(e.pointerId, b);
        if (b.dataset.do!.startsWith('fire')) syncFire();
        else if (b.dataset.do !== 'full') this.act(b.dataset.do!, Number(b.dataset.i ?? 0));
      }
      if (!b || b.dataset.do!.startsWith('fire')) drags.set(e.pointerId, { x: e.clientX, y: e.clientY });
    });
    root.addEventListener('pointermove', (e) => {
      const drag = drags.get(e.pointerId);
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y, W = root.offsetWidth, H = root.offsetHeight;
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.k) {
        const p = this.spot(drag.k);
        p.x = clamp(p.x + dx / W, 0.02, 0.98);
        p.y = clamp(p.y + dy / H, 0.03, 0.97);
        this.place();
      } else g.turnBy((-dx * 1.5) / Math.max(W, H), (dy * 1.5) / Math.max(W, H));
    });
    const end = (e: PointerEvent) => {
      const b = this.held.get(e.pointerId);
      b?.classList.remove('press');
      if (b?.dataset.do === 'full' && e.type === 'pointerup') this.act('full', 0); // browsers only allow it when the finger lifts
      this.held.delete(e.pointerId);
      drags.delete(e.pointerId);
      syncFire();
    };
    root.addEventListener('pointerup', end);
    root.addEventListener('pointercancel', end);
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    root.addEventListener('click', (e) => { // keyboard and screen readers
      const b = (e.target as Element).closest<HTMLElement>('[data-do]');
      if (!b || e.detail || this.editing) return;
      if (b.dataset.do!.startsWith('fire')) { g.firing = g.live; setTimeout(syncFire, 90); } else this.act(b.dataset.do!, Number(b.dataset.i ?? 0));
    });
  }

  // ---- drawing ----

  private set(key: string, value: unknown, apply: () => void) {
    if (this.seen.get(key) === value) return;
    this.seen.set(key, value);
    apply();
  }

  update() {
    const { g, el, root } = this, W = root.clientWidth, H = root.clientHeight;
    const live = g.enemies.filter((e) => e.dead < 0);
    let n = 0;
    for (const e of live) {
      const b = g.box(e);
      if (b) this.tag(n++, b, `${t(`f${e.world}`)} ${Math.round(e.pos.length())} m`, e.hp, e.aim, 'foe', W, H);
    }
    for (const p of g.people) this.tag(n++, p.box, this.label(p), p.hp, p.down > 0 ? 0 : p.aim, p.down > 0 ? 'out' : 'up', W, H);
    for (let i = n; i < this.tags.length; i++) this.set(`tv${i}`, false, () => (this.tags[i].root.style.visibility = 'hidden'));

    const s = Math.ceil(g.left);
    this.set('clock', s, () => { el.clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; el.clock.classList.toggle('low', s <= 5 && g.live); });
    const vs = g.round.play === 'friend' && g.rival;
    this.set('score', vs ? `${g.kills}:${vs.kills}` : g.score, () => (el.score.textContent = vs ? `${g.kills} : ${vs.kills}` : g.score.toLocaleString()));
    this.set('kits', g.kits, () => (el.kits.textContent = String(g.kits)));
    this.set('hp', g.hp, () => { (el.hp.firstChild as HTMLElement).style.scale = `${g.hp / 100} 1`; el.hp.classList.toggle('low', g.hp < 35); });
    this.set('aim', g.aiming, () => { root.classList.toggle('aim', g.aiming); root.querySelector('.scope')!.classList.toggle('on', g.aiming); });
    this.set('scoped', g.scoped, () => root.classList.toggle('scoped', g.scoped));
    this.set('rel', g.reloading > 0, () => root.querySelector('.reload')!.classList.toggle('on', g.reloading > 0));
    this.set('world', g.world, () => (root.querySelector('.world')!.innerHTML = ICON[`w${g.world}`]));
    this.set('locked', g.round.daily, () => ((root.querySelector('.world') as HTMLElement).hidden = g.round.daily));
    this.set('msg', g.reloading > 0 ? 1 : g.healing > 0 ? 2 : 0, () => (el.msg.textContent = g.reloading > 0 ? t('reloading') : g.healing > 0 ? t('healing') : ''));
    this.set('big', g.respawn > 0 ? Math.ceil(g.respawn) : 0, () => (el.big.textContent = g.respawn > 0 ? t('backIn', { n: Math.ceil(g.respawn) }) : ''));
    this.set('chips', `${g.gun}|${g.sight}`, () => (el.chips.innerHTML = g.weapon.sights.map((x, i) => `<button type="button" class="chip${i === g.sight ? ' on' : ''}" data-do="sight" data-i="${i}" aria-label="Zoom ${x.label}">${x.label}</button>`).join('')));
    this.slots.forEach((x, i) => {
      this.set(`s${i}`, `${g.ammo[i]}/${g.reserve[i]}`, () => (x.lastElementChild!.textContent = `${g.ammo[i]}/${g.reserve[i]}`));
      this.set(`o${i}`, i === g.gun, () => x.classList.toggle('on', i === g.gun));
    });
    if (!g.aiming) {
      const gap = Math.round((g.spread * H) / 2 + 2), c = el.cross.children;
      this.set('gap', gap, () => { for (let i = 0; i < 4; i++) (c[i] as HTMLElement).style.translate = ['-1 0', '1 0', '0 -1', '0 1'][i].split(' ').map((v) => `${Number(v) * gap}px`).join(' '); });
    }
    if (this.tick++ % 3 === 0) { this.compass(); this.radar(live); }
  }

  private label(p: Person) {
    const d = `${p.name} · ${Math.round(p.distance)} m`;
    return p.down > 0 ? (this.g.round.play === 'friend' ? `${p.name} · ${t('shotDown')}` : `${t('shotDown')} · ${Math.ceil(p.down)}`) : d;
  }

  private tag(i: number, b: ReturnType<Engine['box']> & object, text: string, hp: number, aim: number, kind: string, W: number, H: number) {
    let x = this.tags[i];
    if (!x) {
      const d = document.createElement('div');
      d.innerHTML = '<b></b><b></b><b></b><b></b><span class="bar"><i></i></span><span class="bar aim"><i></i></span><span class="t"></span>';
      this.el.tags.append(d);
      x = this.tags[i] = { root: d, hp: d.querySelector('.bar i')!, aim: d.querySelector('.aim i')!, name: d.querySelector('.t')!, text: '' };
    }
    this.set(`tk${i}`, kind, () => (x.root.className = `tag ${kind}`));
    this.set(`tv${i}`, true, () => (x.root.style.visibility = 'visible'));
    const s = x.root.style, top = ((1 - b.y1) * H) / 2;
    s.transform = `translate(${((b.x0 + 1) * W) / 2}px,${top}px)`;
    s.width = `${((b.x1 - b.x0) * W) / 2}px`;
    s.height = `${((b.y1 - b.y0) * H) / 2}px`;
    // Close targets reach the top edge: slide their name down so it stays clear of the compass.
    s.setProperty('--push', `${Math.max(0, Math.min(W, H, 560) * (H > W ? 0.32 : 0.23) - top)}px`);
    x.hp.style.scale = `${clamp(hp / 100, 0, 1)} 1`;
    x.aim.style.scale = `${clamp(aim, 0, 1)} 1`;
    if (text !== x.text) { x.text = text; x.name.textContent = text; }
  }

  private pen(c: HTMLCanvasElement) {
    const k = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * k), h = Math.round(c.clientHeight * k);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const p = c.getContext('2d')!;
    p.setTransform(1, 0, 0, 1, 0, 0);
    p.clearRect(0, 0, w, h);
    return { p, w, h };
  }

  private compass() {
    const { p, w, h } = this.pen(this.el.compass as HTMLCanvasElement);
    const deg = (((this.g.bearing * 180) / Math.PI) % 360 + 360) % 360, per = w / 100;
    p.fillStyle = p.strokeStyle = '#fff';
    p.lineWidth = h * 0.05;
    p.textAlign = 'center';
    p.shadowColor = 'rgba(0,0,0,.85)';
    p.shadowBlur = h * 0.12;
    for (let a = Math.ceil((deg - 46) / 15) * 15; a <= deg + 46; a += 15) {
      const x = w / 2 + (a - deg) * per, v = (a + 360) % 360, l = ({ 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' } as Record<number, string>)[v];
      p.globalAlpha = clamp((48 - Math.abs(a - deg)) / 12, 0, 1);
      p.beginPath();
      p.moveTo(x, 0);
      p.lineTo(x, h * (l ? 0.24 : 0.16));
      p.stroke();
      p.font = `500 ${h * (l ? 0.62 : 0.46)}px Teko, sans-serif`;
      p.fillText(l ?? String(v), x, h * (l ? 0.8 : 0.66));
    }
    p.globalAlpha = 1;
    p.fillStyle = '#f6b40e';
    p.beginPath();
    p.moveTo(w / 2 - h * 0.14, h);
    p.lineTo(w / 2 + h * 0.14, h);
    p.lineTo(w / 2, h * 0.84);
    p.fill();
  }

  private radar(live: Enemy[]) {
    const { p, w } = this.pen(this.el.radar as HTMLCanvasElement), r = w / 2, { g } = this;
    p.translate(r, r);
    p.fillStyle = 'rgba(14,14,10,.55)';
    p.strokeStyle = 'rgba(255,255,255,.8)';
    p.lineWidth = r * 0.03;
    p.beginPath();
    p.arc(0, 0, r * 0.96, 0, 7);
    p.fill();
    p.stroke();
    p.strokeStyle = 'rgba(255,255,255,.28)';
    p.beginPath();
    p.arc(0, 0, r * 0.48, 0, 7);
    p.stroke();
    p.fillStyle = 'rgba(246,180,14,.32)';
    p.beginPath();
    p.moveTo(0, 0);
    p.arc(0, 0, r * 0.94, -Math.PI / 2 - 0.52, -Math.PI / 2 + 0.52);
    p.fill();
    const dot = (a: number, metres: number, colour: string, size = 0.09) => {
      const d = Math.min(0.88, metres / 20) * r;
      p.fillStyle = colour;
      p.strokeStyle = '#fff';
      p.beginPath();
      p.arc(Math.sin(a) * d, -Math.cos(a) * d, r * size, 0, 7);
      p.fill();
      p.stroke();
    };
    for (const e of live) dot(Math.atan2(e.pos.x, -e.pos.z) - g.heading, e.pos.length(), '#ff4b2b');
    for (const q of g.people) dot(((q.box.x0 + q.box.x1) / 2) * 0.5, q.distance, q.down > 0 ? '#ff4b2b' : '#35e07a');
    if (g.rivalAt) dot(g.rivalAt.bearing - g.bearing, g.rivalAt.metres, '#f6b40e', 0.13);
    p.fillStyle = '#fff';
    p.beginPath();
    p.moveTo(0, -r * 0.13);
    p.lineTo(r * 0.1, r * 0.12);
    p.lineTo(0, r * 0.05);
    p.lineTo(-r * 0.1, r * 0.12);
    p.fill();
  }
}
