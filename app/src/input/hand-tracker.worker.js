// A classic worker keeps MediaPipe's WASM loader isolated from WebGazer.
const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

let tracker;

self.onmessage = async ({ data }) => {
  const { type, frame, timestamp } = data;
  try {
    if (type === 'start') {
      const { FilesetResolver, HandLandmarker } = await import(`${VISION}/vision_bundle.mjs`);
      const files = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
      tracker = await HandLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL },
        canvas: new OffscreenCanvas(1, 1),
        runningMode: 'VIDEO',
        numHands: 1,
      });
      self.postMessage({ type: 'ready' });
    } else if (type === 'frame') {
      const result = tracker.detectForVideo(frame, timestamp);
      const points = result.landmarks[0];
      const shape = result.worldLandmarks[0] ?? points;
      self.postMessage({ type: 'result', points, shape, timestamp });
    }
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  } finally {
    frame?.close();
  }
};
