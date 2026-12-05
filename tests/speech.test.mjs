import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from './helpers/app.mjs';
import { fakeRecognition, result } from './helpers/speech.mjs';

async function setup(options) {
  const fake = fakeRecognition(options);
  const app = await createApp({ SpeechRecognition: fake.Recognition });
  const speech = app.ns('input/speech.js');
  const events = app.ns('core/events.js');
  const finals = [], interims = [], statuses = [];
  events.on('speech:final', e => finals.push(e));
  events.on('speech:interim', e => interims.push(e));
  events.on('tracking', e => { if (e.source === 'speech') statuses.push(e); });
  speech.start();
  const rec = fake.instances[0];
  return { ...app, speech, finals, interims, statuses, rec, fake };
}

test('recognition reports starting until onstart, with idempotent start and correct configuration', async () => {
  const a = await setup();
  assert.equal(a.speech.getStatus().state, 'starting');
  assert.equal(a.ids.chip.textContent, 'Starting');
  assert.equal(a.rec.lang, 'en-US');
  assert.equal(a.rec.continuous, false);
  assert.equal(a.rec.interimResults, true);
  assert.equal(a.speech.start(), false);
  assert.equal(a.fake.instances.length, 1);
  a.rec.begin();
  assert.equal(a.ids.chip.textContent, 'Listening');
  assert.equal(a.ids.micBtn.attributes['aria-label'], 'Stop microphone');
  assert.equal(a.speech.getStatus().active, true);
});

test('each final utterance starts a fresh session and preserves a suggestion for confirmation', async () => {
  const a = await setup();
  a.type('whiteboard mode');
  let rec = a.rec;
  rec.begin();
  rec.result([result('graph y equals x squared', 0.2)]);
  assert.equal(a.ns('core/strip.js').hasSuggestion(), true);
  rec.end();
  a.clock.advance(250);
  rec = a.fake.instances.at(-1);
  assert.equal(a.ns('core/strip.js').hasSuggestion(), true);
  rec.begin();
  rec.result([result('yes')]);
  assert.equal(a.ns('core/strip.js').hasPending(), true);
  rec.end();
  a.clock.advance(250);
  assert.equal(a.fake.instances.length, 3);

  // Successful utterances keep listening beyond the retry limit.
  for (let i = 0; i < 4; i++) {
    rec = a.fake.instances.at(-1);
    rec.begin();
    rec.result([result('ordinary lecture')]);
    rec.end();
    a.clock.advance(250);
  }
  assert.equal(a.speech.getStatus().requested, true);
  assert.equal(a.fake.instances.length, 7);
});

test('stopping during the post-utterance delay prevents the next session', async () => {
  const a = await setup();
  a.rec.begin();
  a.rec.result([result('ordinary lecture')]);
  a.rec.end();
  a.speech.stop();
  a.clock.advance(1000);
  assert.equal(a.fake.instances.length, 1);
});

test('silence across several recognition sessions keeps the microphone listening', async () => {
  const a = await setup();
  for (let i = 0; i < 5; i++) {
    const rec = a.fake.instances.at(-1);
    rec.begin();
    a.clock.advance(5000);
    rec.error('no-speech');
    rec.end();
    a.clock.advance(1000);
  }
  assert.equal(a.speech.getStatus().requested, true);
  assert.notEqual(a.speech.getStatus().error, 'restart-limit');
  const current = a.fake.instances.at(-1);
  current.begin();
  current.result([result('next slide')]);
  assert.equal(a.finals.at(-1).text, 'next slide');
});

test('normal idle session endings keep listening while immediate endings are bounded', async () => {
  const a = await setup();
  for (let i = 0; i < 5; i++) {
    const rec = a.fake.instances.at(-1);
    rec.begin();
    a.clock.advance(5000);
    rec.end();
    a.clock.advance(250);
  }
  assert.equal(a.speech.getStatus().requested, true);
  assert.equal(a.fake.instances.length, 6);
});

test('processes every changed final from resultIndex, not unchanged entries', async () => {
  const a = await setup(); a.rec.begin();
  a.rec.result([result('ordinary lecture'), result('more explanation'), result('next slide')], 1);
  assert.deepEqual(a.finals.map(e => e.text), ['more explanation', 'next slide']);
  assert.equal(a.finals[0].resultIndex, 1);
  assert.notEqual(a.finals[0].resultId, a.finals[1].resultId);
});

test('deduplicates final indices but allows intentional repeated text at a new index or session', async () => {
  const a = await setup(); a.rec.begin();
  const entries = [result('open settings'), result('open settings')];
  a.rec.result(entries); a.rec.result(entries);
  assert.equal(a.finals.length, 2);
  a.rec.end(); a.clock.advance(250);
  const second = a.fake.instances[1]; second.begin(); second.result([result('open settings')]);
  assert.equal(a.finals.length, 3);
  assert.notEqual(a.finals[0].sessionId, a.finals[2].sessionId);
});

test('interim revisions retain only matching-prefix times and clear removed hypotheses', async () => {
  const a = await setup(); a.rec.begin();
  a.rec.result([result('circle that', 0.9, false)]); a.clock.advance(20);
  a.rec.result([result('circle this', 0.9, false)]); a.clock.advance(20);
  a.rec.result([result('circle this')]);
  assert.deepEqual(Array.from(a.finals[0].words, w => w.t), [5000, 5020]);
  a.rec.result([result('circle this'), result('stale text', 0.9, false)], 1); a.clock.advance(20);
  a.rec.result([result('circle this')], 1); a.clock.advance(20);
  a.rec.result([result('circle this'), result('stale replacement')], 1);
  assert.deepEqual(Array.from(a.finals[1].words, w => w.t), [5080, 5080]);
});

test('new sessions reset transcript indices and all word timing data; late old callbacks are ignored', async () => {
  const a = await setup(); a.rec.begin();
  a.rec.result([result('open', 0.9, false)]); a.clock.advance(50);
  a.rec.end(); a.clock.advance(250);
  const newer = a.fake.instances[1]; newer.begin();
  a.rec.result([result('next slide')]); a.rec.end(); a.rec.error('not-allowed'); a.rec.begin();
  newer.result([result('open settings')]);
  assert.equal(a.finals.length, 1);
  assert.deepEqual(Array.from(a.finals[0].words, w => w.t), [5300, 5300]);
  assert.equal(a.speech.getStatus().state, 'listening');
});

test('stop immediately suppresses buffered results and retries, and waits for end before claiming mic off', async () => {
  const a = await setup(); a.rec.begin(); a.speech.stop();
  assert.equal(a.rec.aborts, 1);
  assert.equal(a.speech.getStatus().state, 'stopping');
  a.rec.result([result('next slide')]); a.rec.error('aborted');
  assert.equal(a.finals.length, 0);
  assert.equal(a.speech.start(), false);
  a.rec.end(); a.clock.advance(5000);
  assert.equal(a.speech.getStatus().state, 'stopped');
  assert.equal(a.fake.instances.length, 1);
  assert.equal(a.speech.start(), true);
  assert.equal(a.fake.instances.length, 2);
});

test('automatic restarts are bounded to three with backoff, even after successful start events', async () => {
  const a = await setup();
  for (const delay of [250, 500, 1000]) {
    const rec = a.fake.instances.at(-1); rec.begin(); rec.end();
    const count = a.fake.instances.length;
    a.clock.advance(delay - 1); assert.equal(a.fake.instances.length, count);
    a.clock.advance(1); assert.equal(a.fake.instances.length, count + 1);
  }
  const last = a.fake.instances.at(-1); last.begin(); last.end(); a.clock.advance(10000);
  assert.equal(a.fake.instances.length, 4);
  assert.equal(a.speech.getStatus().requested, false);
  assert.equal(a.speech.getStatus().state, 'error');
  assert.equal(a.speech.getStatus().error, 'restart-limit');
  assert.match(a.ids.heard.textContent, /3 automatic retries/);
  assert.equal(a.speech.start(), true);
  assert.equal(a.speech.getStatus().restarts, 0);
});

test('stop during restart backoff cancels the scheduled recognition session', async () => {
  const a = await setup(); a.rec.begin(); a.rec.end(); a.speech.stop(); a.clock.advance(5000);
  assert.equal(a.fake.instances.length, 1);
  assert.equal(a.speech.getStatus().state, 'stopped');
});

for (const error of ['not-allowed', 'service-not-allowed', 'audio-capture', 'aborted', 'language-not-supported', 'unknown']) {
  test(`terminal ${error} errors disable automatic restart and leave typed commands available`, async () => {
    const a = await setup(); a.rec.begin(); a.rec.error(error); a.rec.end(); a.clock.advance(10000);
    assert.equal(a.fake.instances.length, 1);
    assert.equal(a.speech.getStatus().state, 'error');
    assert.equal(a.speech.getStatus().requested, false);
    assert.equal(a.ids.chip.textContent, 'Speech error');
    a.type('whiteboard mode'); assert.equal(a.document.body.dataset.mode, 'whiteboard');
  });
}

for (const error of ['network', 'no-speech']) {
  test(`${error} can restart only after the failing session ends`, async () => {
    const a = await setup(); a.rec.begin(); a.rec.error(error);
    a.clock.advance(1000); assert.equal(a.fake.instances.length, 1);
    a.rec.end(); a.clock.advance(250); assert.equal(a.fake.instances.length, 2);
    a.fake.instances[1].begin();
    assert.equal(a.speech.getStatus().error, null);
    assert.equal(a.speech.getStatus().state, 'listening');
  });
}

test('synchronous permission denial is handled without throwing or retry loops', async () => {
  const a = await setup({ startError: Object.assign(new Error('denied'), { name: 'NotAllowedError' }) });
  a.clock.advance(5000);
  assert.equal(a.speech.getStatus().state, 'error');
  assert.equal(a.speech.getStatus().error, 'not-allowed');
  assert.match(a.ids.heard.textContent, /permission denied/);
  assert.equal(a.fake.instances.length, 1);
});

test('generic start exceptions are reported, and absent end/start events time out honestly', async () => {
  const failure = await setup({ startError: new Error('service unavailable') });
  assert.equal(failure.speech.getStatus().state, 'error');
  const a = await setup(); a.clock.advance(a.speech.SESSION_TIMEOUT_MS);
  assert.equal(a.speech.getStatus().requested, false);
  assert.equal(a.rec.aborts, 1);
  a.clock.advance(a.speech.SESSION_TIMEOUT_MS);
  assert.match(a.ids.heard.textContent, /browser microphone control/);
  assert.equal(a.fake.instances.length, 1);
});

test('legacy stop fallback and synchronous end do not leave a stale watchdog', async () => {
  const a = await setup({ legacyStop: true, abortEnds: true }); a.rec.begin();
  a.speech.stop(); a.clock.advance(20000);
  assert.equal(a.rec.stops, 1);
  assert.equal(a.speech.getStatus().state, 'stopped');
});

test('pause leaves microphone on, ignores ordinary commands, and permits resume/stop/cancel controls', async () => {
  const a = await setup(); a.rec.begin(); a.rec.result([result('pause listening')]);
  assert.equal(a.speech.getStatus().paused, true);
  assert.equal(a.rec.aborts, 0);
  assert.match(a.ids.heard.textContent, /microphone is still on/);
  const count = a.finals.length;
  a.rec.result([result('pause listening'), result('next slide')], 1);
  a.rec.result([result('pause listening'), result('next slide'), result('resume listening')], 2);
  assert.equal(a.finals.length, count + 1);
  assert.equal(a.speech.getStatus().paused, false);
  a.rec.result([result('pause listening'), result('next slide'), result('resume listening')]);
  assert.equal(a.finals.length, count + 1);
  a.rec.result([result('pause listening'), result('next slide'), result('resume listening'), result('stop listening')], 3);
  assert.equal(a.speech.getStatus().requested, false);
});

test('pause while inactive does not falsely claim an active microphone; resume can start a stopped service', async () => {
  const a = await setup(); a.speech.stop(); a.rec.end();
  assert.equal(a.speech.pause(), false);
  assert.equal(a.speech.getStatus().state, 'stopped');
  assert.equal(a.speech.resume(), true);
  assert.equal(a.fake.instances.length, 2);
});

test('pause/resume drops unfinished utterances, resets word observations, and survives a bounded restart', async () => {
  const a = await setup(); a.rec.begin(); a.rec.result([result('open', 1, false)]);
  a.speech.pause(); a.clock.advance(20); a.speech.resume();
  a.rec.result([result('open settings')]);
  assert.equal(a.finals.length, 0);
  a.rec.result([result('open settings'), result('open settings')], 1);
  assert.deepEqual(Array.from(a.finals[0].words, w => w.t), [5020, 5020]);
  a.speech.pause(); a.rec.end(); a.clock.advance(250); a.fake.instances[1].begin();
  assert.equal(a.speech.getStatus().state, 'paused');
});

test('malformed results and empty transcripts cannot emit commands; nomatch remains recoverable', async () => {
  const a = await setup(); a.rec.begin();
  for (const index of [-1, NaN, 2, 0.5, undefined]) a.rec.onresult({ results: [result('next slide')], resultIndex: index });
  a.rec.result([result('  '), null]); assert.equal(a.finals.length, 0);
  a.rec.onnomatch(); assert.match(a.ids.heard.textContent, /No clear speech command/);
  assert.equal(a.speech.getStatus().state, 'listening');
});

test('multiple finals stop dispatching immediately when the first shuts down recognition', async () => {
  const a = await setup(); a.rec.begin(); a.rec.result([result('stop listening'), result('next slide')]);
  assert.deepEqual(a.finals.map(e => e.text), ['stop listening']);
});

test('interim utterances observed during pause cannot become commands after resume', async () => {
  const a = await setup(); a.rec.begin(); a.speech.pause();
  a.rec.result([result('next', 0.9, false)]); a.speech.resume(); a.rec.result([result('next slide')]);
  assert.equal(a.finals.length, 0);
  a.rec.result([result('next slide'), result('next slide')], 1); assert.equal(a.finals.length, 1);
});

test('vendor-prefixed recognition remains supported and constructor failures are contained', async () => {
  const fake = fakeRecognition();
  const a = await createApp({ webkitSpeechRecognition: fake.Recognition });
  assert.equal(a.ns('input/speech.js').supported(), true);
  a.ids.micBtn.onclick(); assert.equal(fake.instances.length, 1);
  const b = await createApp({ SpeechRecognition: class { constructor() { throw new Error('unavailable'); } } });
  assert.equal(b.ns('input/speech.js').start(), false);
  assert.equal(b.ids.chip.textContent, 'Speech error');
});

test('leaving the document shuts down recognition and prevents automatic restart', async () => {
  const a = await setup(); a.rec.begin(); a.dispatch('pagehide');
  assert.equal(a.rec.aborts, 1); a.rec.end(); a.clock.advance(5000);
  assert.equal(a.fake.instances.length, 1);
  assert.equal(a.speech.getStatus().state, 'stopped');
});

test('removed paused interim indices may be reused by a new intentional command', async () => {
  const a = await setup(); a.rec.begin(); a.speech.pause();
  a.rec.result([result('next', 1, false)]);
  a.rec.result([], 0); // the browser removes its interim hypothesis
  a.speech.resume(); a.rec.result([result('open settings')]);
  assert.equal(a.finals.length, 1);
  assert.equal(a.finals[0].text, 'open settings');
});
