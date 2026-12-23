export type CameraProblem = 'camHttps' | 'camBlocked' | 'camNone' | 'camBusy';
export class CameraError extends Error { constructor(readonly why: CameraProblem) { super(why); } }

export async function openBackCamera(video: HTMLVideoElement, height = 1080) {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new CameraError(isSecureContext ? 'camNone' : 'camHttps');
  }
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: Math.round((height * 16) / 9) },
        height: { ideal: height },
        frameRate: { ideal: 30 },
      },
    });
  } catch (e) {
    const name = (e as DOMException).name;
    throw new CameraError(name === 'NotAllowedError' ? 'camBlocked' : name === 'NotReadableError' ? 'camBusy' : 'camNone');
  }
  video.srcObject = stream;
  await video.play();
  return stream;
}
