import { FilesetResolver, ImageSegmenter, ObjectDetector } from '@mediapipe/tasks-vision';
import { MASK, type Detection, type FromWorker, type ToWorker } from './types';

const post = (m: FromWorker, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);

// The library drops its runtime factory after creating one task, and a cached module import does not
// set it again, so the second model would fail to load. It calls this hook when present.
Object.assign(self, {
  import: async (url: string) => {
    const m = await import(/* @vite-ignore */ url);
    Object.assign(self, { ModuleFactory: m.default });
  },
});

let detector: ObjectDetector | undefined;
let segmenter: ImageSegmenter | undefined;

async function download(urls: string[]) {
  const loaded = urls.map(() => 0), total = urls.map(() => 0);
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  return Promise.all(urls.map(async (url, i) => {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error(`Could not load ${url} (${res.status})`);
    total[i] = Number(res.headers.get('content-length')) || 7e6;
    const chunks: Uint8Array[] = [], reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded[i] += value.length;
      post({ type: 'progress', loaded: sum(loaded), total: Math.max(sum(total), sum(loaded)) });
    }
    const out = new Uint8Array(loaded[i]);
    let at = 0;
    for (const c of chunks) { out.set(c, at); at += c.length; }
    return out;
  }));
}

async function init(m: Extract<ToWorker, { type: 'init' }>) {
  const [det, seg] = await download([m.detector, m.outline]);
  const files = await FilesetResolver.forVisionTasks(m.wasm, true);
  const create = async (delegate: 'GPU' | 'CPU') => {
    detector = await ObjectDetector.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: det.slice(), delegate },
      runningMode: 'IMAGE', categoryAllowlist: ['person'], scoreThreshold: 0.36, maxResults: 6,
    });
    segmenter = await ImageSegmenter.createFromOptions(files, {
      baseOptions: { modelAssetBuffer: seg.slice(), delegate },
      runningMode: 'IMAGE', outputConfidenceMasks: true, outputCategoryMask: false,
    });
  };
  let delegate: 'GPU' | 'CPU' = 'GPU';
  try { await create('GPU'); } catch (e) {
    console.warn('GPU detection unavailable, using CPU', e);
    detector?.close();
    segmenter?.close();
    await create((delegate = 'CPU'));
  }
  // The first run compiles the models and takes seconds, so do it while the loading screen is up.
  const blank = new OffscreenCanvas(MASK, MASK);
  blank.getContext('2d')!.fillRect(0, 0, MASK, MASK);
  detector!.detect(blank.transferToImageBitmap());
  blank.getContext('2d')!.fillRect(0, 0, MASK, MASK);
  segmenter!.segment(blank.transferToImageBitmap()).close();
  post({ type: 'ready', delegate });
}

function frame({ bitmap, crop, outline }: Extract<ToWorker, { type: 'frame' }>) {
  const t0 = performance.now(), people: Detection[] = [];
  let mask: Uint8Array<ArrayBuffer> | undefined;
  try {
    for (const d of detector!.detect(bitmap).detections) {
      const b = d.boundingBox;
      if (!b) continue;
      people.push({
        x: crop.x + (b.originX / bitmap.width) * crop.w, y: crop.y + (b.originY / bitmap.height) * crop.h,
        w: (b.width / bitmap.width) * crop.w, h: (b.height / bitmap.height) * crop.h,
        score: d.categories[0]?.score ?? 0,
      });
    }
    if (outline) {
      const r = segmenter!.segment(outline.bitmap);
      mask = new Uint8Array(r.confidenceMasks![0].getAsUint8Array());
      r.close();
    }
  } finally {
    bitmap.close();
    outline?.bitmap.close();
  }
  post({ type: 'result', people, crop, outline: outline && mask && { id: outline.id, box: outline.box, mask }, ms: performance.now() - t0 }, mask ? [mask.buffer] : []);
}

self.onmessage = async (e: MessageEvent<ToWorker>) => {
  try {
    if (e.data.type === 'init') await init(e.data);
    else frame(e.data);
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
