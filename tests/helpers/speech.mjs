// Controllable Web Speech API double. No microphone, network or permissions used.
export function fakeRecognition({ startError, abortEnds = false, legacyStop = false } = {}) {
  const instances = [];
  class Recognition {
    constructor() {
      instances.push(this);
      this.starts = 0;
      this.aborts = 0;
      this.stops = 0;
      if (legacyStop) this.abort = undefined;
    }
    start() { this.starts++; if (startError) throw startError; }
    abort() { this.aborts++; if (abortEnds) this.end(); }
    stop() { this.stops++; if (abortEnds) this.end(); }
    begin() { this.onstart?.(); }
    end() { this.onend?.(); }
    error(error) { this.onerror?.({ error }); }
    result(results, resultIndex = 0) { this.onresult?.({ resultIndex, results }); }
  }
  return { Recognition, instances };
}

export function result(text, confidence = 0.95, isFinal = true) {
  const entry = [{ transcript: text, confidence }];
  entry.isFinal = isFinal;
  return entry;
}
