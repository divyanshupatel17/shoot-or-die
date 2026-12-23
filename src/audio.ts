import { clamp, rand } from './geom';
import { store } from './store';
import clips from './voices.json';

export type Clip = keyof typeof clips;
const some = (n: string, k: number) => Array.from({ length: k }, (_, i) => `${n}${i}` as Clip);
const pick = <T>(a: readonly T[]) => a[Math.floor(Math.random() * a.length)];
const YELLS = some('die', 8), OWS = some('ow', 6), MINE = some('me', 4), MEDIC = some('medic', 3);
const LINES: Clip[] = [...MEDIC, 'help1', 'help2', 'leg', 'face', 'out', 'why', 'mom', 'cover', 'backup'];

/** Effects are generated on the device; voices come from one small file. */
export class Sound {
  private ac?: AudioContext;
  private out!: GainNode;
  private tail!: ConvolverNode;
  private noise!: AudioBuffer;
  private talk!: GainNode;
  private voices?: AudioBuffer;
  private pack?: ArrayBuffer;
  private busyUntil = 0;

  /** Browsers only start sound from a tap. */
  unlock() {
    if (!this.ac) {
      const ac = (this.ac = new AudioContext());
      const limiter = ac.createDynamicsCompressor();
      limiter.connect(ac.destination);
      this.out = ac.createGain();
      this.out.connect(limiter);
      this.talk = ac.createGain();
      this.talk.connect(limiter);
      this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const n = ac.sampleRate * 1.1, ir = ac.createBuffer(2, n, ac.sampleRate);
      for (let c = 0; c < 2; c++) {
        const a = ir.getChannelData(c);
        for (let i = 0; i < n; i++) a[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 5;
      }
      this.tail = ac.createConvolver();
      this.tail.buffer = ir;
      const wet = ac.createGain();
      wet.gain.value = 0.22;
      this.tail.connect(wet).connect(limiter);
    }
    this.volume();
    void this.ac.resume();
    if (this.pack) {
      void this.ac.decodeAudioData(this.pack).then((b) => { this.voices = b; }, () => {});
      this.pack = undefined;
    }
  }

  volume() {
    if (!this.ac) return;
    this.out.gain.value = store.sfx * 0.85;
    this.talk.gain.value = store.voice;
  }

  usePack(b: ArrayBuffer) { this.pack = b; }

  /** Plays one clip. `solo` lines wait their turn so two people never talk over each other. */
  say(name: Clip, o: { rate?: number; vol?: number; pan?: number; echo?: boolean; solo?: boolean; delay?: number } = {}) {
    const ac = this.ac, at = clips[name];
    if (!ac || !this.voices || !at || !store.voice) return false;
    const t = ac.currentTime + (o.delay ?? 0), rate = o.rate ?? 1;
    if (o.solo) {
      if (t < this.busyUntil) return false;
      this.busyUntil = t + at[1] / rate + 0.1;
    }
    const s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner();
    s.buffer = this.voices;
    s.playbackRate.value = rate;
    g.gain.value = o.vol ?? 1;
    p.pan.value = clamp(o.pan ?? 0, -1, 1);
    s.connect(g).connect(p).connect(this.talk);
    if (o.echo) g.connect(this.tail);
    s.start(t, Math.max(0, at[0] - 0.005), at[1] + 0.03);
    return true;
  }

  private tint(world: number) { return { rate: [1, 0.68, 1.35, 0.6, 1.12][world] * rand(0.94, 1.07), echo: world === 1 }; }

  /** Someone was hit and is still standing. */
  ow(world: number, pan: number) { if (Math.random() < 0.55) this.say(pick(OWS), { ...this.tint(world), pan, vol: 0.75 }); }

  /** Someone went down: a yell, or a line such as "Medic!". */
  scream(world: number, pan: number) {
    const swear: Clip[] = store.swear === 'off' ? [] : store.swear === 'full' ? ['fit1', 'fit2'] : ['fit1b', 'fit2b'];
    const line = world !== 3 && Math.random() < 0.55;
    if (!line || !this.say(pick([...LINES, ...swear, ...swear]), { ...this.tint(world), pan, solo: true })) this.say(pick(YELLS), { ...this.tint(world), pan, vol: 0.9 });
  }

  growl(pan: number) { this.say(pick(OWS), { rate: rand(0.42, 0.55), pan, vol: 0.8, echo: true }); }
  myPain(low: boolean) { if (!low || Math.random() < 0.6 || !this.say(pick(MEDIC), { solo: true })) this.say(pick(MINE), { vol: 0.9 }); }

  private burst(o: { t?: number; len: number; freq: number; to?: number; q?: number; type?: BiquadFilterType; vol: number; wet?: boolean; pan?: number }) {
    const ac = this.ac;
    if (!ac || !store.sfx) return;
    const t = ac.currentTime + (o.t ?? 0);
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), p = ac.createStereoPanner();
    src.buffer = this.noise;
    f.type = o.type ?? 'lowpass';
    f.Q.value = o.q ?? 0.7;
    f.frequency.setValueAtTime(o.freq, t);
    if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.len);
    g.gain.setValueAtTime(o.vol, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + o.len);
    p.pan.value = o.pan ?? 0;
    src.connect(f).connect(g).connect(p).connect(this.out);
    if (o.wet) g.connect(this.tail);
    src.start(t, Math.random() * 0.5, o.len + 0.02);
  }

  private tone(o: { t?: number; len: number; freq: number; to?: number; vol: number; type?: OscillatorType; wet?: boolean }) {
    const ac = this.ac;
    if (!ac || !store.sfx) return;
    const t = ac.currentTime + (o.t ?? 0), osc = ac.createOscillator(), g = ac.createGain();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.freq, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + o.len);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(o.vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + o.len);
    osc.connect(g).connect(this.out);
    if (o.wet) g.connect(this.tail);
    osc.start(t);
    osc.stop(t + o.len + 0.02);
  }

  shot(gun: number, world: number) {
    const v = rand(0.92, 1.08);
    if (world === 2) {
      this.tone({ len: 0.09, freq: 620 * v, to: 120, vol: 0.32, type: 'square' });
      this.burst({ len: 0.08, freq: 2400, vol: 0.35 });
      return;
    }
    const p = [{ f: 5200, l: 0.16, v: 0.8, th: 150 }, { f: 6800, l: 0.1, v: 0.55, th: 190 }, { f: 4200, l: 0.38, v: 1.1, th: 110 }][gun];
    this.burst({ len: 0.025, freq: 7000, type: 'highpass', vol: 0.4 });
    this.burst({ len: p.l, freq: p.f * v, to: 420, vol: p.v, wet: true });
    this.tone({ len: p.l * 0.9, freq: p.th * v, to: 42, vol: p.v * 0.7 });
    if (world === 1) this.tone({ len: 0.3, freq: 900 * v, to: 180, vol: 0.12, type: 'triangle', wet: true });
  }

  click(freq = 2600, vol = 0.35, t = 0) {
    this.burst({ t, len: 0.035, freq, q: 5, type: 'bandpass', vol });
    this.burst({ t, len: 0.012, freq: 6000, type: 'highpass', vol: vol * 0.5 });
  }

  hit(head: boolean) {
    this.tone({ len: 0.05, freq: head ? 2100 : 1250, vol: 0.16, type: 'triangle' });
    if (head) this.tone({ t: 0.035, len: 0.16, freq: 2900, vol: 0.14, type: 'triangle' });
  }

  kill() {
    [520, 780, 1040].forEach((f, i) => this.tone({ t: i * 0.06, len: 0.14, freq: f, vol: 0.13, type: 'triangle' }));
  }

  enemyShot(pan: number, world: number) {
    if (world === 1) this.tone({ len: 0.5, freq: 300, to: 900, vol: 0.13, wet: true });
    this.burst({ len: 0.14, freq: 2600, to: 500, vol: 0.35, wet: true, pan });
  }

  hurt() {
    this.tone({ len: 0.18, freq: 120, to: 50, vol: 0.5 });
    this.burst({ len: 0.08, freq: 900, vol: 0.4 });
  }

  warp() {
    this.tone({ len: 0.7, freq: 110, to: 700, vol: 0.13, type: 'sawtooth', wet: true });
    this.burst({ len: 0.7, freq: 300, to: 5200, q: 2, type: 'bandpass', vol: 0.3, wet: true });
  }

  heal() {
    [440, 550, 660].forEach((f, i) => this.tone({ t: i * 0.1, len: 0.2, freq: f, vol: 0.09 }));
  }
}
