/** Rectangle in uv space of the full camera frame. */
export interface Box { x: number; y: number; w: number; h: number }
export interface Detection extends Box { score: number }

export const MASK = 256;

export type ToWorker =
  | { type: 'init'; wasm: string; detector: string; outline: string }
  | { type: 'frame'; bitmap: ImageBitmap; crop: Box; outline?: { id: number; box: Box; bitmap: ImageBitmap } };

export type FromWorker =
  | { type: 'progress'; loaded: number; total: number }
  | { type: 'ready'; delegate: 'GPU' | 'CPU' }
  | { type: 'error'; message: string }
  | { type: 'result'; people: Detection[]; crop: Box; outline?: { id: number; box: Box; mask: Uint8Array<ArrayBuffer> }; ms: number };
