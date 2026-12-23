import { LinearFilter, NoColorSpace, Texture, VideoTexture } from 'three';
import qrcode from 'qrcode-generator';
import { openBackCamera, CameraError, type CameraProblem } from './camera';
import { drawCard, gridText, share } from './card';
import { Engine, type Result, type Round, type Source } from './engine';
import { buzz } from './haptics';
import { getLang, LANGS, setLang, t, type Lang, type Word } from './i18n';
import { between, Net, type Msg, type Peer } from './net';
import { Orientation } from './orientation';
import type { World } from './render/look';
import { accuracy, verdict, VOICED } from './roast';
import { roastLine } from './i18n';
import { canFull, canInstall, install, isFull, onInstallChange, setFull } from './shell';
import { daily, dareLink, dayOf, readDare, record, save, store, streak, type Dare, type Play, type Store } from './store';
import { Hud } from './ui/hud';
import { ICON } from './ui/icons';
import type { Loader } from './ui/loader';
import { PersonDetector } from './vision/detector';
import { WEAPONS } from './weapons';

const $ = <T extends HTMLElement>(s: string, r: ParentNode = document) => r.querySelector<T>(s)!;
/** Names come from other people's phones and links, so they are always escaped. */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plain = (x: Texture) => { x.colorSpace = NoColorSpace; x.minFilter = x.magFilter = LinearFilter; x.generateMipmaps = false; return x; };
const touch = matchMedia('(pointer: coarse)').matches;
/** The public website has no server to introduce two phones, so it leaves Friends out. */
const FRIENDS = import.meta.env.MODE !== 'web';
const KINDS = ([['solo', 'solo', 'soloInfo'], ['street', 'street', 'streetInfo'], ['friend', 'friends', 'friendsInfo']] as [Play, Word, Word][]).filter((k) => FRIENDS || k[0] !== 'friend');
const SECONDS = 45, MATCH = 120;

export async function start(loader: Loader, street: Blob, voices: Blob | null) {
  const ui = $('#ui'), hudRoot = $('#hud'), toastEl = $('#toast');
  const photo = plain(new Texture(await createImageBitmap(street, { imageOrientation: 'flipY' })));
  photo.flipY = false;
  photo.needsUpdate = true;
  const demo: Source = { picture: photo, size: () => (innerWidth > innerHeight ? [1920, 1080] : [1080, 1920]), pano: { left: 4.95, width: 4.2, top: 0.698, height: 1.396 }, lane: { yaw: 2.6, half: 1.5, near: 5, far: 17 } };
  const g = new Engine($<HTMLCanvasElement>('#view'), demo), hud = new Hud(hudRoot, g), gyro = new Orientation(), net = new Net();
  const video = Object.assign(document.createElement('video'), { playsInline: true, muted: true });
  if (voices) g.sound.usePack(await voices.arrayBuffer());

  let stream: MediaStream | null = null, camera: Source | null = null, finder: PersonDetector | null = null;
  let practice = false, dare: Dare | null = readDare(location.hash), wake: WakeLockSentinel | null = null, toastFor = 0;
  let mate: Peer | null = null, mateReady = false, mateDeaths = 0, meReady = false, pending: { peer: Peer; world: World } | null = null;
  let place: { lat: number; lng: number } | null = null, watch = 0, beat = 0;
  if (dare) { store.world = dare.world; store.play = 'solo'; }
  if (!FRIENDS && store.play === 'friend') store.play = 'solo';

  const toast = (s: string) => { toastEl.textContent = s; toastEl.classList.add('on'); clearTimeout(toastFor); toastFor = window.setTimeout(() => toastEl.classList.remove('on'), 2600); };
  const show = (html: string) => { ui.innerHTML = html; paintFull(); };
  const on = (s: string, f: (e: HTMLElement) => void) => ui.querySelectorAll<HTMLElement>(s).forEach((e) => e.addEventListener('click', () => f(e)));
  const inGame = (yes: boolean) => { hudRoot.hidden = !yes; if (yes) { hud.place(); hud.refresh(); } };
  ui.addEventListener('pointerdown', (e) => { if ((e.target as Element).closest('button')) { g.sound.unlock(); g.sound.click(2400, 0.16); buzz('tap'); } });

  // ---- full screen and install ----

  const fullButton = (cls: string) => (canFull ? `<button class="${cls}" data-a="full"></button>` : '');
  const installButton = (cls: string) => (canInstall() ? `<button class="${cls}" data-a="install">${cls === 'get' ? `${ICON.install}<span><b>${t('install')}</b><small>${t('installInfo')}</small></span>` : t('install')}</button>` : '');
  const paintFull = () => {
    const word = t(isFull() ? 'exitFull' : 'fullScreen');
    ui.querySelectorAll('[data-a=full]').forEach((e) => { if (e.classList.contains('sq')) { e.innerHTML = ICON[isFull() ? 'shrink' : 'expand']; e.setAttribute('aria-label', word); } else e.textContent = word; });
    hud.bars();
  };
  const flipFull = () => { store.full = !isFull(); save(); void setFull(store.full); };
  document.addEventListener('fullscreenchange', paintFull);
  hud.onFull = flipFull;
  onInstallChange(() => { if (ui.querySelector('.home')) home(); });
  ui.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLElement>('[data-a]')?.dataset.a;
    if (a === 'full') flipFull();
    else if (a === 'install') void install().then((how) => { if (how !== 'asked') installSteps(how); }, () => installSteps('menu'));
  });

  function installSteps(how: 'ios' | 'menu') {
    show(`<section class="panel"><header><button class="sq" data-a="back" aria-label="${t('close')}">${ICON.back}</button><h2>${t('install')}</h2></header>
      ${how === 'ios' ? `<p class="lead">${t('iosFull')}</p>` : ''}<p class="lead"><b>${t(how === 'ios' ? 'iosSteps' : 'menuSteps')}</b></p></section>`);
    on('[data-a=back]', home);
  }

  // ---- dashboard ----

  function home() {
    inGame(false);
    net.close();
    mate = null;
    if (!g.attract || camera) { stopCamera(); g.idle(); g.setSource(demo); }
    g.setWorld(store.world as World);
    const d = daily(), days = streak(), best = store.best[store.world], kind = KINDS.find((k) => k[0] === store.play)!;
    const facts = [days > 1 ? `<span>${ICON.flame}${t('days', { n: days })}</span>` : '', best ? `<span>${t('best')} ${best.toLocaleString()}</span>` : ''].join('');
    show(`<section class="home">
      <header><h1>Shoot or Die</h1><nav>${fullButton('sq')}<button class="sq" data-a="share" aria-label="${t('share')}">${ICON.share}</button><button class="sq" data-a="settings" aria-label="${t('settings')}">${ICON.gear}</button></nav></header>
      <div class="hero"><h2>${t(`w${store.world}` as Word)}</h2><p>${t(`w${store.world}i` as Word)}</p><p class="facts">${facts}</p>${dare ? '' : installButton('get')}</div>
      ${dare ? `<p class="dare">${esc(t('beat', { name: dare.name, n: dare.score.toLocaleString() }))}</p>` : ''}
      <div class="sheet">
        <div class="worlds">${[0, 1, 2, 3, 4].map((w) => `<button data-w="${w}" class="${w === store.world ? 'on' : ''}" aria-pressed="${w === store.world}">${ICON[`w${w as World}`]}${t(`w${w}` as Word)}</button>`).join('')}</div>
        <div class="kinds">${KINDS.map(([k, n]) => `<button data-k="${k}" class="${k === store.play ? 'on' : ''}" aria-pressed="${k === store.play}">${t(n)}</button>`).join('')}</div>
        <p class="info">${t(kind[2])}</p>
        <button class="start" data-a="play">${t('play')}</button>
        <button class="today" data-a="today"><span><b>${t('today')} ${d.number}: ${t(`w${d.world}` as Word)} + ${WEAPONS[d.gun].name}</b>${t('todayInfo')}</span><i>${store.dailyDay === d.day && store.dailyBest ? store.dailyBest.toLocaleString() : ''}</i></button>
      </div></section>`);
    // World names differ a lot in length between languages.
    const title = $('.hero h2', ui), over = title.scrollWidth / title.clientWidth;
    if (over > 1) title.style.fontSize = `${parseFloat(getComputedStyle(title).fontSize) / over * 0.98}px`;
    const pick = (w: number) => { store.world = (w + 5) % 5; save(); home(); };
    on('[data-w]', (e) => pick(Number(e.dataset.w)));
    on('[data-k]', (e) => { store.play = e.dataset.k as Play; save(); home(); });
    on('[data-a=settings]', () => settings(home));
    on('[data-a=share]', () => void share(`Shoot or Die. ${t('soloInfo')}`, location.href.split('#')[0]).then((r) => r === 'copied' && toast(t('copied'))));
    on('[data-a=play]', () => (store.play === 'friend' ? friends() : void begin({ play: store.play, world: store.world as World, gun: g.gun, daily: false, seconds: SECONDS })));
    on('[data-a=today]', () => void begin({ play: 'solo', world: d.world as World, gun: d.gun, daily: true, seconds: SECONDS }));
    let x0 = 0;
    const hero = $('.hero', ui);
    hero.addEventListener('pointerdown', (e) => { x0 = e.clientX; });
    hero.addEventListener('pointerup', (e) => { const dx = (e.clientX - x0) * (getLang() === 'ar' ? -1 : 1); if (Math.abs(dx) > 40) pick(store.world + (dx < 0 ? 1 : -1)); });
  }

  // ---- settings ----

  function settings(back: () => void) {
    type Key = keyof Store;
    const flag = (k: Key, w: Word) => `<div class="row"><label for="s-${k}">${t(w)}</label><input type="checkbox" id="s-${k}" data-flag="${k}" ${store[k] ? 'checked' : ''}></div>`;
    const slide = (k: Key, w: Word, lo: number, hi: number) => `<div class="row"><label for="s-${k}">${t(w)}</label><input type="range" id="s-${k}" data-num="${k}" min="${lo}" max="${hi}" step="0.05" value="${store[k] as number}"></div>`;
    const seg = (k: Key, w: Word, o: [string, Word][], note?: Word) => `<div class="row"><span>${t(w)}</span><div class="seg" role="group" aria-label="${t(w)}">${o.map(([v, n]) => `<button data-seg="${k}" data-v="${v}" class="${store[k] === v ? 'on' : ''}" aria-pressed="${store[k] === v}">${t(n)}</button>`).join('')}</div>${note ? `<small>${t(note)}</small>` : ''}</div>`;
    show(`<section class="panel"><header><button class="sq" data-a="back" aria-label="${t('close')}">${ICON.back}</button><h2>${t('settings')}</h2></header>
      <button class="wide" data-a="edit">${t('buttons')}</button>${installButton('wide pale')}
      ${slide('look', 'lookSpeed', 0.4, 2.2)}${flag('gyro', 'gyro')}${flag('assist', 'assist')}
      ${seg('finder', 'finder', [['fast', 'fast'], ['sharp', 'sharp']], 'finderInfo')}
      ${seg('quality', 'graphics', [['saver', 'saver'], ['auto', 'auto'], ['max', 'max']])}
      ${slide('sfx', 'sfx', 0, 1)}${slide('voice', 'voice', 0, 1)}
      ${seg('swear', 'swear', [['off', 'off'], ['bleep', 'bleep'], ['full', 'full']])}
      ${flag('vibrate', 'vibrate')}${flag('shake', 'shake')}${flag('roast', 'roastMe')}${flag('location', 'location')}
      <div class="row"><label for="s-name">${t('yourName')}</label><input type="text" id="s-name" maxlength="14" autocomplete="nickname" value="${esc(store.name)}"></div>
      <div class="row"><label for="s-lang">${t('language')}</label><select id="s-lang">${Object.entries(LANGS).map(([k, n]) => `<option value="${k}" ${k === getLang() ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <p class="credits">Voices: Kenney (CC0), OpenGameArt (CC0), Kokoro. Street photo: Poly Haven (CC0). Vision: MediaPipe. 3D: three.js.</p></section>`);
    const again = () => { const y = $('.panel', ui).scrollTop; settings(back); $('.panel', ui).scrollTop = y; };
    on('[data-a=back]', () => { save(); back(); });
    on('[data-a=edit]', () => editor(() => settings(back)));
    on('[data-seg]', (e) => { (store as Record<string, unknown>)[e.dataset.seg!] = e.dataset.v; save(); g.setQuality(); again(); });
    ui.querySelectorAll<HTMLInputElement>('[data-flag]').forEach((e) => e.addEventListener('change', () => { (store as Record<string, unknown>)[e.dataset.flag!] = e.checked; save(); buzz('tap'); }));
    ui.querySelectorAll<HTMLInputElement>('[data-num]').forEach((e) => {
      e.addEventListener('input', () => { (store as Record<string, unknown>)[e.dataset.num!] = Number(e.value); g.sound.volume(); });
      e.addEventListener('change', () => { save(); if (e.dataset.num === 'sfx') g.sound.shot(0, 0); if (e.dataset.num === 'voice') g.sound.scream(0, 0); });
    });
    $<HTMLInputElement>('#s-name').addEventListener('change', (e) => { store.name = (e.target as HTMLInputElement).value.trim().slice(0, 14); save(); });
    $<HTMLSelectElement>('#s-lang').addEventListener('change', (e) => { store.lang = (e.target as HTMLSelectElement).value; save(); void setLang(store.lang as Lang).then(again); });
  }

  /** Drag any button, set its size. Sideways and upright layouts are kept apart. */
  function editor(back: () => void) {
    const was = g.attract, left = g.left;
    if (was) g.left = SECONDS;
    inGame(true);
    show(`<section class="tools"><p>${t('dragHint')}</p><label aria-disabled="true">${t('size')}<input type="range" min="0.6" max="1.8" step="0.02" value="1" disabled></label>
      <div><button data-a="reset">${t('reset')}</button><button data-a="lefty">${t('lefty')}</button><button class="ok" data-a="done">${t('done')}</button></div></section>`);
    ui.style.pointerEvents = 'none';
    const range = $<HTMLInputElement>('.tools input'), label = $('.tools label');
    hud.edit((k) => { range.disabled = !k; label.setAttribute('aria-disabled', String(!k)); range.value = String(hud.size); });
    range.addEventListener('input', () => hud.resize(Number(range.value)));
    on('[data-a=reset]', () => hud.resetLayout());
    on('[data-a=lefty]', () => hud.mirror());
    on('[data-a=done]', () => { save(); hud.edit(null); g.left = left; inGame(!was); back(); });
  }

  // ---- starting a round ----

  function stopCamera() {
    stream?.getTracks().forEach((x) => x.stop());
    stream = camera = null;
    video.srcObject = null;
    void wake?.release().catch(() => {});
    wake = null;
  }

  async function begin(o: Round) {
    const motion = gyro.start(); // iPhone only allows this straight from the tap
    g.sound.unlock();
    if (touch && store.full) void setFull(true);
    if (history.state !== 'play') history.pushState('play', '');
    const cold = !practice && (!camera || (o.play !== 'solo' && (!finder || finder.model !== store.finder)));
    if (cold) {
      loader.open(t('loadCam'));
      loader.set(4, 18);
      try {
        await motion;
        if (!camera) {
          stream = await openBackCamera(video, store.quality === 'saver' ? 720 : 1080);
          stream.getVideoTracks()[0]?.addEventListener('ended', () => { if (g.live) pause(); camera = null; });
          camera = { picture: plain(new VideoTexture(video)), size: () => [video.videoWidth || 1280, video.videoHeight || 720], video, gyro };
        }
      } catch (e) { loader.hide(); return trouble(o, e instanceof CameraError ? e.why : 'camNone'); }
      loader.set(20);
      if (o.play !== 'solo') {
        loader.label(t('loadFind'));
        try {
          if (finder && finder.model !== store.finder) { finder.close(); finder = null; }
          finder ??= new PersonDetector(g.view, store.finder, (f) => { loader.set(20 + f * 55, 76); if (f >= 1) { loader.label(t('loadWarm')); loader.set(76, 98); } });
          await finder.ready;
        } catch (e) { console.error(e); finder?.close(); finder = null; loader.hide(); return trouble(o, 'finderFail'); }
      }
      await loader.close();
    }
    if (!document.hidden) navigator.wakeLock?.request('screen').then((w) => { wake = w; }, () => {});
    if (camera) camera.people = finder ?? undefined;
    if (o.play === 'friend') { meReady = true; if (mate) net.send(mate.id, { t: 'ready' }); if (!mateReady) { show(`<section class="stop"><h2>${esc(t('waiting', { name: mate?.name ?? '' }))}</h2><button class="wide pale" data-a="home">${t('home')}</button></section>`); on('[data-a=home]', leave); return; } }
    play(o);
  }

  function play(o: Round) {
    show('');
    g.setSource(practice || !camera ? demo : camera);
    inGame(true);
    g.begin(practice ? { ...o, play: 'solo' } : o);
    g.sound.say('go');
    // Asking for the camera can throw the player out of full screen. The first tap of the round puts it back.
    if (touch && store.full && !isFull()) addEventListener('pointerup', () => { if (g.live && store.full) void setFull(true); }, { once: true, capture: true });
    toast(t(o.play === 'friend' ? 'onlyTwo' : 'look'));
  }

  function trouble(o: Round, why: CameraProblem | 'finderFail') {
    show(`<section class="stop"><h2>${t(why)}</h2><button class="wide" data-a="retry">${t('retry')}</button>${o.play === 'solo' ? `<button class="wide pale" data-a="practice">${t('noCam')}</button>` : ''}<button class="wide pale" data-a="home">${t('home')}</button></section>`);
    on('[data-a=retry]', () => void begin(o));
    on('[data-a=practice]', () => { practice = true; play(o); });
    on('[data-a=home]', leave);
  }

  function leave() {
    if (mate) net.send(mate.id, { t: 'bye' });
    stopMatch();
    practice = false;
    if (history.state === 'play') history.back(); else home();
  }

  function pause() {
    if (!g.live || g.paused) return;
    g.firing = false;
    if (g.round.play !== 'friend') g.paused = true; // a duel does not wait
    show(`<section class="panel halt"><header><h2>Shoot or Die</h2></header><button class="wide" data-a="resume">${t('resume')}</button>${fullButton('wide pale')}<button class="wide pale" data-a="settings">${t('settings')}</button><button class="wide pale" data-a="end">${t('end')}</button></section>`);
    on('[data-a=resume]', resume);
    on('[data-a=settings]', () => settings(() => { g.paused = false; pause(); }));
    on('[data-a=end]', () => { g.paused = false; g.finish('quit', true); });
  }
  function resume() { show(''); inGame(true); g.paused = false; }
  hud.onPause = pause;

  // ---- the end ----

  async function over(r: Result) {
    inGame(false);
    toastEl.classList.remove('on');
    const rival = g.rival ? { name: g.rival.name, kills: g.rival.kills } : undefined, vs = r.play === 'friend';
    const best = record(r.score, r.world, r.daily) && !vs, kind = verdict(r, rival?.kills ?? 0);
    const line = store.roast ? roastLine(kind, { acc: accuracy(r), shots: r.shots, s: Math.max(1, Math.round(r.lasted)), n: r.reloads, k: r.kills, c: r.combo, name: rival?.name ?? '' })
      : vs ? t(r.kills > rival!.kills ? 'won' : r.kills < rival!.kills ? 'lost' : 'draw') : `${r.kills} ${t('kills')}`;
    const beaten = dare && !vs && r.score > dare.score;
    show(`<section class="over"><div class="card"><canvas aria-label="${esc(`${r.score}. ${line}`)}" role="img"></canvas></div>
      <div class="acts"><button class="main" data-a="share">${ICON.share}${t('share')}</button><button data-a="again">${t('again')}</button><button data-a="home" aria-label="${t('home')}">${ICON.home}</button></div></section>`);
    const c = $<HTMLCanvasElement>('.over canvas');
    await drawCard(c, r, line, { best, rival });
    buzz(best ? 'kill' : 'magIn');
    g.sound.click(700, 0.6);
    const clips = store.roast && (getLang() === 'en' || vs) ? VOICED[kind] : undefined;
    if (best) g.sound.say('newbest', { delay: 0.5, solo: true });
    else if (clips) g.sound.say(clips[Math.floor(Math.random() * clips.length)], { delay: 0.55, solo: true });
    if (beaten) toast(`${t('won')} ${r.score.toLocaleString()} : ${dare!.score.toLocaleString()}`);
    // Ready before the tap, because the share sheet only opens straight from one.
    const picture = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'));
    on('[data-a=share]', () => {
      const text = vs ? `SHOOT OR DIE ${r.kills}:${rival!.kills}\n${line}` : `SHOOT OR DIE ${r.daily ? `#${daily().number} ` : ''}${r.score.toLocaleString('en')} · ${t(`w${r.world}` as Word)} · x${r.combo}\n${gridText(r.grid)}\n${line}`;
      void share(text, dareLink({ name: store.name, score: r.score, world: r.world, daily: r.daily }), picture).then((x) => x === 'copied' && toast(t('copied')));
    });
    on('[data-a=again]', () => { if (vs) { const m = mate; stopMatch(); if (m) challenge(m); else leave(); } else void begin({ play: r.play, world: r.world, gun: r.gun, daily: r.daily, seconds: SECONDS }); });
    on('[data-a=home]', leave);
  }

  // ---- friends on the same Wi-Fi ----

  function friends() {
    if (net.online === null) net.open(store.name || `Player ${net.id.slice(0, 3).toUpperCase()}`);
    const list = net.peers.map((p) => `<div class="peer"><b>${esc(p.name)}</b><button data-p="${p.id}">${t('invite')}</button></div>`).join('');
    let qr = '';
    if (net.online) { const q = qrcode(0, 'M'); q.addData(net.address); q.make(); qr = `<div class="qr">${q.createSvgTag({ scalable: true, margin: 3 })}<code>${esc(net.address)}</code></div>`; }
    show(`<section class="panel"><header><button class="sq" data-a="back" aria-label="${t('close')}">${ICON.back}</button><h2>${t('friends')}</h2></header>
      ${net.online === false ? `<p>${t('noServer')}</p><button class="wide" data-a="retry">${t('retry')}</button>` : `<h3 style="font-size:30px;padding:6px 0 8px">${t('nearby')}</h3>${list || `<p>${t('searching')}</p>`}${qr}`}
      <div class="row"><label for="f-name">${t('yourName')}</label><input type="text" id="f-name" maxlength="14" value="${esc(store.name)}"></div></section>`);
    on('[data-a=back]', () => { net.close(); home(); });
    on('[data-a=retry]', () => { net.close(); friends(); });
    on('[data-p]', (e) => { const p = net.peers.find((x) => x.id === e.dataset.p); if (p) challenge(p); });
    $<HTMLInputElement>('#f-name').addEventListener('change', (e) => { store.name = (e.target as HTMLInputElement).value.trim().slice(0, 14); save(); net.close(); friends(); });
  }
  net.onChange = () => { if (ui.querySelector('.panel #f-name') && document.activeElement?.id !== 'f-name') friends(); };

  function challenge(p: Peer) {
    pending = { peer: p, world: store.world as World };
    net.send(p.id, { t: 'invite', world: store.world });
    show(`<section class="stop"><h2>${esc(t('waiting', { name: p.name }))}</h2><button class="wide pale" data-a="cancel">${t('close')}</button></section>`);
    on('[data-a=cancel]', () => { net.send(p.id, { t: 'bye' }); pending = null; friends(); });
  }

  function duel(p: Peer, world: World) {
    stopMatch();
    mate = p;
    mateReady = meReady = false;
    mateDeaths = 0;
    pending = null;
    g.rival = { name: p.name, hp: 100, down: false, kills: 0 };
    void begin({ play: 'friend', world, gun: g.gun, daily: false, seconds: MATCH });
    if (store.location && navigator.geolocation) watch = navigator.geolocation.watchPosition((x) => {
      place = { lat: x.coords.latitude, lng: x.coords.longitude };
      if (mate && x.coords.accuracy < 60) net.send(mate.id, { t: 'loc', ...place, acc: x.coords.accuracy });
    }, () => {}, { enableHighAccuracy: true, maximumAge: 1000 });
    beat = window.setInterval(tell, 400);
  }

  const deaths = () => g.deaths;
  function tell() { if (mate && g.live) net.send(mate.id, { t: 'state', hp: g.hp, down: g.respawn > 0, kills: g.kills, deaths: deaths() }); }

  function stopMatch() {
    clearInterval(beat);
    if (watch) navigator.geolocation.clearWatch(watch);
    watch = 0;
    place = null;
    net.unlink();
    mate = null;
    g.rival = g.rivalAt = null;
  }

  net.onMsg = (from, m: Msg) => {
    if (m.t === 'invite') {
      if (g.live) { net.send(from.id, { t: 'no' }); return; }
      const world = (m.world >= 0 && m.world < 5 ? m.world : 0) as World;
      ui.querySelector('.ask')?.remove();
      ui.insertAdjacentHTML('beforeend', `<section class="panel ask" data-from="${from.id}"><h2 style="font-size:42px;margin-bottom:8px">${esc(t('asks', { name: from.name }))}</h2><button class="wide" data-a="yes">${t('accept')}</button><button class="wide pale" data-a="not">${t('close')}</button></section>`);
      buzz('kill');
      g.sound.say('ready');
      on('[data-a=yes]', () => { net.send(from.id, { t: 'accept' }); duel(from, world); });
      on('[data-a=not]', () => { net.send(from.id, { t: 'no' }); ui.querySelector('.ask')?.remove(); });
    } else if (m.t === 'bye' && $('.ask', ui)?.dataset.from === from.id) $('.ask', ui).remove(); // they took it back
    else if (m.t === 'accept' && pending?.peer.id === from.id) {
      const { world } = pending;
      duel(from, world);
      void net.link(from);
    } else if ((m.t === 'no' || m.t === 'bye') && (pending?.peer.id === from.id || mate?.id === from.id)) {
      toast(t('gone', { name: from.name }));
      pending = null;
      if (g.live && mate) g.finish('quit', true);
      else if (mate || ui.querySelector('.stop')) { stopMatch(); friends(); }
      mate = null;
      ui.querySelector('.ask')?.remove();
    } else if (mate?.id !== from.id) return;
    else if (m.t === 'ready') { mateReady = true; if (meReady && !g.live) play({ play: 'friend', world: g.world, gun: g.gun, daily: false, seconds: MATCH }); }
    else if (m.t === 'hit') { g.takeHit(Math.min(260, Math.max(0, Number(m.n) || 0)), null); tell(); }
    else if (m.t === 'state' && g.rival) {
      g.rival = { ...g.rival, hp: Number(m.hp) || 0, down: !!m.down, kills: Number(m.kills) || 0 };
      if (m.deaths > mateDeaths) { mateDeaths = m.deaths; g.rivalDown(); }
    } else if (m.t === 'loc' && place) g.rivalAt = between(place, m);
  };

  // ---- wiring ----

  g.onEvent = (e) => {
    if (e.type === 'hit') hud.hit(e.damage, e.head);
    else if (e.type === 'kill') hud.kill(e.combo, e.bonus);
    else if (e.type === 'hurt') hud.hurt(e.angle);
    else if (e.type === 'alone') toast(t('alone'));
    else if (e.type === 'rivalHit') { if (mate) net.send(mate.id, { t: 'hit', n: e.damage, head: e.head }); }
    else if (e.type === 'down') { if (mate) tell(); } else if (e.type === 'over') void over(e.result);
  };
  g.afterFrame = () => { if (!hudRoot.hidden && !g.attract) hud.update(); };
  addEventListener('popstate', () => { if (mate) net.send(mate.id, { t: 'bye' }); if (g.live) g.live = false; stopMatch(); practice = false; home(); });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && g.live) { if (g.paused) resume(); else pause(); } });
  addEventListener('pagehide', () => { if (mate) net.send(mate.id, { t: 'bye' }); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pause(); g.stop(); return; }
    g.start();
    if (stream) void video.play().catch(() => {});
  });

  g.start();
  home();
  await new Promise((r) => setTimeout(r, 60));
  await loader.close();
  if (dayOf() !== store.lastDay && store.lastDay) toast(`${t('today')} ${daily().number}`);
  if (import.meta.env.DEV || import.meta.env.MODE === 'test' || location.hash.includes('debug')) Object.assign(window, { game: { g, hud, net, store, get finder() { return finder; } } });
}
