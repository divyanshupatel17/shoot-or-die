const root = document.getElementById('load')!, num = root.querySelector('b')!, line = root.querySelector('p')!, bar = document.getElementById('bar')!;

/** The loading screen. The number only ever goes up, and creeps while a step cannot report progress. */
export class Loader {
  private at = 0;
  private goal = 0;
  private limit = 0;
  private timer = 0;

  open(label = '') {
    this.at = this.goal = this.limit = 0;
    root.classList.remove('off');
    this.label(label);
    this.draw();
    clearInterval(this.timer);
    this.timer = window.setInterval(() => {
      if (this.at < this.goal) this.at = Math.min(this.goal, this.at + Math.max(0.6, (this.goal - this.at) * 0.22));
      else if (this.at < this.limit) this.at += (this.limit - this.at) * 0.012;
      this.draw();
    }, 33);
  }

  label(text: string) { line.textContent = text; }

  /** Real progress, 0..100. `creep` is how far the number may drift on its own until the next report. */
  set(p: number, creep = p) {
    this.goal = Math.max(this.goal, p);
    this.limit = Math.max(this.goal, creep);
  }

  async close() {
    this.goal = this.limit = 100;
    await new Promise<void>((res) => { const i = setInterval(() => { if (this.at >= 100) { clearInterval(i); res(); } }, 30); });
    await new Promise((r) => setTimeout(r, 120));
    clearInterval(this.timer);
    root.classList.add('off');
  }

  hide() { clearInterval(this.timer); root.classList.add('off'); }

  private draw() {
    const n = Math.floor(this.at);
    num.textContent = String(n);
    root.setAttribute('aria-valuenow', String(n));
    bar.style.setProperty('--p', `${this.at}%`);
  }
}

/** Downloads a file and reports how much has arrived. */
export async function fetchBytes(url: string, onPart: (fraction: number) => void) {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Could not load ${url} (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 6e5, parts: BlobPart[] = [], reader = res.body.getReader();
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onPart(Math.min(1, got / total));
  }
  return new Blob(parts);
}
