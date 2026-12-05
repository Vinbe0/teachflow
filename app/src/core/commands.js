// Command interpreter: matches recognised text against the commands of the
// active mode, then the global commands. Unknown text close to a known command
// produces a "Did you mean ...?" suggestion instead of a guess.
// Owner: Adiyar Malik-Aidar (speech command parsing). Modes register their own commands.
//
// A command: { phrase: 'next slide' | RegExp, run(match, ctx), edits: boolean, example: string }
//   edits: true  -> goes through the cancel window in the command strip
//   edits: false -> runs at once (easy to undo, e.g. changing a slide)
//   fallback: true -> explicit unsupported-command feedback after close suggestions

const registry = new Map(); // mode id or 'global' -> command[]

export function register(scope, commands) {
  registry.set(scope, [...(registry.get(scope) || []), ...commands]);
}

const units = new Map('zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ').map((word, i) => [word, i]));
const tens = new Map(['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'].map((word, i) => [word, (i + 2) * 10]));
const scales = new Map([['thousand', 1000], ['million', 1000000]]);
const numberWord = word => units.has(word) || tens.has(word);

// Parse one unambiguous cardinal number; adjacent single digits remain separate
// (the triangle command needs "three four five" -> "3 4 5"). No expression eval.
function cardinal(tokens, start) {
  let i = start, total = 0, group = 0, consumed = false, lastScale = Infinity;
  while (i < tokens.length) {
    let part;
    if (units.has(tokens[i])) part = units.get(tokens[i++]);
    else if (tens.has(tokens[i])) {
      part = tens.get(tokens[i++]);
      if (units.has(tokens[i]) && units.get(tokens[i]) < 10) part += units.get(tokens[i++]);
    } else break;
    consumed = true;
    if (tokens[i] === 'hundred' && part > 0 && part < 10) {
      part *= 100;
      i++;
      if (tokens[i] === 'and' && numberWord(tokens[i + 1])) i++;
      if (numberWord(tokens[i])) {
        if (tens.has(tokens[i])) {
          part += tens.get(tokens[i++]);
          if (units.has(tokens[i]) && units.get(tokens[i]) < 10) part += units.get(tokens[i++]);
        } else part += units.get(tokens[i++]);
      }
    }
    group += part;
    const scale = scales.get(tokens[i]);
    if (!scale || scale >= lastScale) break;
    total += group * scale;
    group = 0;
    lastScale = scale;
    i++;
    if (tokens[i] === 'and' && numberWord(tokens[i + 1])) i++;
  }
  return consumed ? { value: String(total + group), end: i } : null;
}

function numericalWords(text) {
  // Only split a hyphen joining number words; keep negative signs and formulas.
  text = text.replace(/([a-z]+)-([a-z]+)/g, (all, a, b) => numberWord(a) && numberWord(b) ? `${a} ${b}` : all);
  const tokens = text.split(' ');
  const output = [];
  for (let i = 0; i < tokens.length;) {
    const start = i;
    const negative = ['minus', 'negative'].includes(tokens[i]);
    if (negative) i++;
    let parsed = cardinal(tokens, i);
    if (!parsed && /^(?:\d+(?:\.\d+)?|\.\d+)$/.test(tokens[i] || '')) parsed = { value: tokens[i], end: i + 1 };
    let value = parsed?.value ?? '0';
    let end = parsed?.end ?? i;
    if (tokens[end] === 'point') {
      let decimal = '';
      let j = end + 1;
      while ((units.has(tokens[j]) && units.get(tokens[j]) < 10) || /^\d+$/.test(tokens[j] || '')) {
        decimal += units.has(tokens[j]) ? units.get(tokens[j]) : tokens[j];
        j++;
      }
      if (decimal && !value.includes('.')) { value += `.${decimal}`; end = j; parsed = { value, end }; }
    }
    if (!parsed) { output.push(tokens[start]); i = start + 1; continue; }
    output.push(`${negative ? '-' : ''}${value}`);
    i = end;
  }
  return output.join(' ');
}

function normaliseText(text, mathematical = false) {
  if (typeof text !== 'string') return '';
  const input = text.trim().toLowerCase().replace(/−/g, '-');
  const math = mathematical || /^graph\s+y\s*(?:equals\b|=)/.test(input);
  const clean = input.replace(/[.!?,]/g, (mark, i, value) => {
    if (mark === '.' && /\d/.test(value[i + 1] || '') && (/[\d\sx×+\-=(*/^]/.test(value[i - 1] || '') || i === 0)) return mark;
    // Preserve unsupported factorials for rejection in spoken and typed formulas.
    if (mark === '!' && (math || /[=^*/]/.test(value) && /[\dxyz)\]²³]/.test(value[i - 1] || ''))) return mark;
    return mark === ',' ? ' ' : '';
  }).replace(/\s+/g, ' ');
  return numericalWords(clean).trim();
}

export function normalise(text) {
  return normaliseText(text);
}

// ASR confidence is an optional recogniser estimate, never a string-distance score.
export const LOW_CONFIDENCE = 0.65; // provisional; must be calibrated with real participants
export function recognitionConfidence(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null;
}

// null means this is not an answer. Reuse for speech, typed and button input.
export function confirmation(text) {
  const answer = normalise(text);
  return answer === 'yes' ? true : answer === 'no' ? false : null;
}

function match(cmd, text) {
  if (typeof cmd.phrase === 'string') return cmd.phrase === text ? [text] : null;
  return text.match(cmd.phrase);
}

export function find(mode, raw) {
  const text = normalise(raw);
  let fallback = null;
  for (const scope of [mode, 'global']) {
    for (const cmd of registry.get(scope) || []) {
      const m = match(cmd, text);
      if (m) {
        if (cmd.fallback) fallback ??= { cmd, m, text };
        else return { cmd, m, text };
      }
    }
  }
  const candidate = suggest(mode, text);
  if (!candidate && fallback) return fallback;
  return { cmd: null, text, suggestion: candidate?.phrase ?? null,
    textSimilarity: candidate?.similarity ?? null };
}

// Decision only: the shell keeps responsibility for executing mode handlers.
export function plan(mode, raw, { source = 'typed', confidence, confirmed = false } = {}) {
  const found = find(mode, raw);
  const asr = recognitionConfidence(confidence);
  const speech = source === 'speech';
  const safetyControl = ['cancel', 'stop listening', 'pause listening', 'resume listening'].includes(found.text);
  const modeCommand = /^(present|annotate|quiz|whiteboard)(?: mode)?$/.test(found.text);
  const needsConfirmation = speech && !confirmed && !safetyControl && !modeCommand && asr !== null && asr < LOW_CONFIDENCE;
  let kind = 'execute';
  if (!found.cmd) {
    const first = found.text.split(' ')[0];
    const candidate = normalise(found.suggestion).split(' ');
    const commandLike = found.text.length <= 160 && found.text.split(' ').length <= candidate.length + 1 &&
      first && candidate[0] && distance(first, candidate[0]) <= 1;
    const quizVote = mode === 'quiz' && confirmation(found.suggestion) !== null;
    kind = found.suggestion && (!speech || (commandLike && !quizVote)) ? 'suggest' : speech ? 'ignore' : 'unknown';
  } else if (needsConfirmation) {
    // Quiz answers must never create a suggestion that could consume the next vote.
    kind = mode === 'quiz' && confirmation(found.text) !== null ? 'repeat' : 'confirm';
  }
  return { ...found, kind, needsConfirmation, recognitionConfidence: asr,
    textSimilarity: found.textSimilarity ?? null };
}

export function examples(mode) {
  return [...(registry.get(mode) || []), ...(registry.get('global') || [])].map(c => c.example || c.phrase).filter(e => typeof e === 'string');
}

function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

function suggest(mode, text) {
  let best = null;
  if (!text || text.length > 160) return null;
  for (const phrase of examples(mode)) {
    const canonical = normalise(phrase);
    const dist = distance(text, canonical);
    if (dist <= Math.max(2, Math.round(phrase.length * 0.25)) && (!best || dist < best.dist)) best = { phrase, dist, similarity: 1 - dist / Math.max(text.length, canonical.length) };
  }
  return best;
}

// Restricted polynomial grammar: sums of signed constants, x and x^2 terms.
// Converts spoken operators, then parses tokens; never executes an expression.
export function parsePolynomial(raw) {
  const expression = normaliseText(raw, true).replace(/\bsquared\b/g, '^2').replace(/²/g, '^2').replace(/×/g, '*')
    .replace(/\b(plus|minus|negative|times)\b/g, word => ({ plus: '+', minus: '-', negative: '-', times: '*' })[word])
    .trim();
  if (!expression || expression.length > 120) throw new Error('Use y = ax² + bx + c or y = mx + b.');
  const number = '(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
  // Allow spacing around grammar tokens, never inside a number or exponent.
  const variable = new RegExp(`^([+-]?)\\s*(?:(${number})\\s*\\*?\\s*)?x(?:\\s*\\^\\s*([12]))?$`);
  const constant = new RegExp(`^[+-]?\\s*${number}$`);
  const terms = expression.match(/[+-]?[^+-]+/g) || [];
  if (terms.join('') !== expression || terms.length > 6) throw new Error('Use a sum of at most six constant, x or x² terms.');
  const coefficients = [0, 0, 0];
  for (const rawTerm of terms) {
    const term = rawTerm.trim();
    const match = term.match(variable);
    let degree, value;
    if (match) {
      degree = Number(match[3] || 1);
      value = (match[1] === '-' ? -1 : 1) * Number(match[2] || 1);
    } else if (constant.test(term)) { degree = 0; value = Number(term.replace(/\s+/g, '')); }
    else throw new Error('Unsupported expression. Use y = ax² + bx + c; no functions, division, parentheses or other powers.');
    if (!Number.isFinite(value) || Math.abs(value) > 1000 || (value !== 0 && Math.abs(value) < 0.01)) {
      throw new Error('Each nonzero coefficient must have magnitude between 0.01 and 1000.');
    }
    coefficients[degree] += value;
  }
  if (coefficients.some(value => !Number.isFinite(value) || Math.abs(value) > 1000 || (value !== 0 && Math.abs(value) < 0.01 - 1e-12))) {
    throw new Error('Combined coefficients must be zero or have magnitude between 0.01 and 1000.');
  }
  return { a: coefficients[2] || 0, b: coefficients[1] || 0, c: coefficients[0] || 0 };
}
