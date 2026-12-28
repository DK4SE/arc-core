/**
 * Writes a moving GIF. `frames`: RGBA pixels, one after the other. What did not change since the frame before is left
 * transparent, which keeps the file small.
 */
const CLEAR = 255,
  WIPE = 256,
  END = 257;
const key = (r, g, b) => ((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2);

/** The 255 colours that serve these pictures best: the widest group is cut in two until there are enough. */
function palette(samples) {
  const seen = new Map();
  for (const data of samples)
    for (let n = 0; n < data.length; n += 4) {
      const k = key(data[n], data[n + 1], data[n + 2]);
      seen.set(k, (seen.get(k) ?? 0) + 1);
    }
  const total = group => group.reduce((sum, c) => sum + c[3], 0),
    groups = [[...seen].map(([k, n]) => [k >> 12, (k >> 6) & 63, k & 63, n])];
  while (groups.length < CLEAR) {
    let best = { score: 0 };
    for (const [at, group] of groups.entries())
      for (const axis of [0, 1, 2]) {
        let low = 64,
          high = -1;
        for (const colour of group) {
          low = Math.min(low, colour[axis]);
          high = Math.max(high, colour[axis]);
        }
        const score = (high - low) * total(group) ** 0.35;
        if (score > best.score) best = { score, at, axis };
      }
    if (!best.score) break;
    const group = groups[best.at].sort((a, b) => a[best.axis] - b[best.axis]),
      half = total(group) / 2;
    let sum = 0,
      cut = 0;
    while (cut < group.length - 1 && (sum += group[cut][3]) < half) cut++;
    cut = Math.max(1, cut);
    groups.splice(best.at, 1, group.slice(0, cut), group.slice(cut));
  }
  return groups.map(group =>
    [0, 1, 2].map(n =>
      Math.min(255, Math.round((group.reduce((sum, c) => sum + c[n] * c[3], 0) / total(group)) * 4 + 1.5))
    )
  );
}
/** Colour → its place in the palette. The eye is keenest on green. */
function finder(colours) {
  const known = new Map();
  return k => {
    if (known.has(k)) return known.get(k);
    const [r, g, b] = [(k >> 12) * 4 + 2, ((k >> 6) & 63) * 4 + 2, (k & 63) * 4 + 2];
    let near = 0,
      least = Infinity;
    for (const [n, c] of colours.entries()) {
      const far = (c[0] - r) ** 2 * 2 + (c[1] - g) ** 2 * 4 + (c[2] - b) ** 2;
      if (far < least) [near, least] = [n, far];
    }
    known.set(k, near);
    return near;
  };
}
/** LZW, as GIF wants it. */
function pack(pixels) {
  const bytes = [];
  let bits = 0,
    held = 0,
    size = 9,
    words = new Map(),
    next = END + 1,
    now = pixels[0];
  const put = code => {
    bits |= code << held;
    for (held += size; held >= 8; held -= 8) {
      bytes.push(bits & 255);
      bits >>>= 8;
    }
  };
  put(WIPE);
  for (let n = 1; n < pixels.length; n++) {
    const word = (now << 8) | pixels[n];
    if (words.has(word)) {
      now = words.get(word);
      continue;
    }
    put(now);
    if (next < 4096) {
      words.set(word, next);
      if (next === 1 << size && size < 12) size++;
      next++;
    } else {
      put(WIPE);
      [words, next, size] = [new Map(), END + 1, 9];
    }
    now = pixels[n];
  }
  put(now);
  put(END);
  if (held) bytes.push(bits & 255);
  return bytes;
}

export function gif({ width, height, count, seconds, frame, samples }) {
  const colours = palette(samples.map(frame)),
    find = finder(colours),
    out = [],
    word = v => out.push(v & 255, v >> 8),
    letters = text => out.push(...[...text].map(ch => ch.charCodeAt(0)));
  letters("GIF89a");
  word(width);
  word(height);
  out.push(0xf7, 0, 0);
  for (let n = 0; n < 256; n++) out.push(...(colours[n] ?? [0, 0, 0]));
  letters("\x21\xff\x0bNETSCAPE2.0");
  out.push(3, 1, 0, 0, 0);
  let before,
    shown = 0;
  for (let n = 0; n < count; n++) {
    const data = frame(n),
      now = new Uint8Array(width * height);
    for (let at = 0; at < now.length; at++) now[at] = find(key(data[at * 4], data[at * 4 + 1], data[at * 4 + 2]));
    const until = Math.round(((n + 1) * seconds * 100) / count);
    out.push(0x21, 0xf9, 4, 5);
    word(until - shown);
    shown = until;
    out.push(CLEAR, 0, 0x2c);
    for (const v of [0, 0, width, height]) word(v);
    out.push(0, 8);
    const bytes = pack(before ? now.map((v, at) => (v === before[at] ? CLEAR : v)) : now);
    for (let at = 0; at < bytes.length; at += 255) {
      const part = bytes.slice(at, at + 255);
      out.push(part.length, ...part);
    }
    out.push(0);
    before = now;
  }
  out.push(0x3b);
  return new Uint8Array(out);
}
