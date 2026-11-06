// Command interpreter: matches recognised text against the commands of the
// active mode, then the global commands. Unknown text close to a known command
// produces a "Did you mean ...?" suggestion instead of a guess.
// Owner: Adiyar Malik-Aidar (speech command parsing). Modes register their own commands.
//
// A command: { phrase: 'next slide' | RegExp, run(match, ctx), edits: boolean, example: string }
//   edits: true  -> goes through the 1.5 s cancel window in the command strip
//   edits: false -> runs at once (easy to undo, e.g. changing a slide)

const registry = new Map(); // mode id or 'global' -> command[]

export function register(scope, commands) {
  registry.set(scope, [...(registry.get(scope) || []), ...commands]);
}

function normalise(text) {
  return text.trim().toLowerCase().replace(/[.!?,]/g, '').replace(/\s+/g, ' ');
}

function match(cmd, text) {
  if (typeof cmd.phrase === 'string') return cmd.phrase === text ? [text] : null;
  return text.match(cmd.phrase);
}

export function find(mode, raw) {
  const text = normalise(raw);
  for (const scope of [mode, 'global']) {
    for (const cmd of registry.get(scope) || []) {
      const m = match(cmd, text);
      if (m) return { cmd, m, text };
    }
  }
  return { cmd: null, text, suggestion: suggest(mode, text) };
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
  for (const phrase of examples(mode)) {
    const dist = distance(text, phrase);
    if (dist <= Math.max(2, Math.round(phrase.length * 0.25)) && (!best || dist < best.dist)) best = { phrase, dist };
  }
  return best ? best.phrase : null;
}
