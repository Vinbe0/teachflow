// Speech input through the Web Speech API.
// Owner: Adiyar Malik-Aidar.
// Emits speech:interim and speech:final (with a time stamp per word, needed for gaze fusion).
//
// TODO(Adiyar):
//  - handle "stop listening" / "start listening" and restart after the browser ends a session
//  - ignore speech that is not a command (only text matching the active mode's commands runs)
//  - test in a noisy room and tune the confidence threshold
import { emit } from '../core/events.js';

let rec = null;
let listening = false;
let wordTimes = [];

export function supported() {
  return !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

export function start() {
  if (!supported() || listening) return false;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  rec = new SR();
  rec.lang = 'en-US';
  rec.continuous = true;
  rec.interimResults = true;
  rec.onresult = e => {
    const result = e.results[e.results.length - 1];
    const words = result[0].transcript.trim().split(/\s+/);
    // first time we see word i, remember when it was heard
    for (let i = wordTimes.length; i < words.length; i++) wordTimes.push(performance.now());
    if (result.isFinal) {
      emit('speech:final', { text: result[0].transcript.trim(), confidence: result[0].confidence, words: words.map((word, i) => ({ word, t: wordTimes[i] })) });
      wordTimes = [];
    } else {
      emit('speech:interim', { text: result[0].transcript.trim() });
    }
  };
  rec.onend = () => { if (listening) rec.start(); };
  rec.onerror = e => emit('tracking', { source: 'speech', ok: false, error: e.error });
  rec.start();
  listening = true;
  return true;
}

export function stop() {
  listening = false;
  rec?.stop();
}
