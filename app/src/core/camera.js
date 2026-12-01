export function createCamera(video, requestStream) {
  let stream;
  let pending;

  function start() {
    if (stream) return Promise.resolve(stream);
    if (pending) return pending;

    const request = Promise.resolve().then(requestStream).then(next => {
      if (pending !== request) {
        for (const track of next.getTracks()) track.stop();
        return null;
      }
      stream = next;
      video.srcObject = stream;
      video.hidden = false;
      // Some browsers leave a reused preview paused after replacing its stream.
      video.play?.()?.catch(() => {});
      return stream;
    }).finally(() => {
      if (pending === request) pending = null;
    });
    pending = request;
    return request;
  }

  function stop() {
    pending = null;
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    video.pause?.();
    video.srcObject = null;
    video.hidden = true;
  }

  return { start, stop, get active() { return Boolean(stream); } };
}
