// A dedicated worker isolates Face Landmarker's synchronous inference and WASM.
const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

let tracker;

self.onmessage = async ({ data: { type, frame, timestamp } }) => {
  try {
    if (type === 'start') {
      const { FilesetResolver, FaceLandmarker } = await import(`${VISION}/vision_bundle.mjs`);
      const files = await FilesetResolver.forVisionTasks(`${VISION}/wasm`);
      tracker = await FaceLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: MODEL },
        canvas: new OffscreenCanvas(1, 1),
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFacialTransformationMatrixes: true,
      });
      self.postMessage({ type: 'ready' });
    } else if (type === 'frame') {
      const { facialTransformationMatrixes } = tracker.detectForVideo(frame, timestamp);
      self.postMessage({ type: 'result', pose: facialTransformationMatrixes[0], timestamp });
    }
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error) });
  } finally {
    frame?.close();
  }
};
