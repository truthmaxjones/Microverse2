/**
 * Deterministic seeded PRNG and 3D gradient / simplex-style noise library.
 * Pure TypeScript with zero rendering dependencies for fast unit testing and cross-platform determinism.
 */

export function hashSeedString(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function createSeededRng(seed: string | number): () => number {
  let state = typeof seed === 'number' ? seed >>> 0 : hashSeedString(seed);
  if (state === 0) state = 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Ergonomic deterministic seeded PRNG wrapper used by ecology, genetics, and simulation modules.
 */
export class SeededRNG {
  private readonly fn: () => number;

  constructor(seed: string | number) {
    this.fn = createSeededRng(seed);
  }

  public next(): number {
    return this.fn();
  }

  public range(min: number, max: number): number {
    return min + (max - min) * this.fn();
  }

  public int(min: number, maxInclusive: number): number {
    return Math.floor(this.range(min, maxInclusive + 1));
  }

  public pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.fn() * items.length) % items.length];
  }
}

const GRAD3: ReadonlyArray<[number, number, number]> = [
  [1, 1, 0],
  [-1, 1, 0],
  [1, -1, 0],
  [-1, -1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 1],
  [0, -1, 1],
  [0, 1, -1],
  [0, -1, -1],
];

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + t * (b - a);
}

export class SeededNoise3D {
  private readonly perm: Uint8Array;
  private readonly permMod12: Uint8Array;

  constructor(seed: string | number) {
    const rng = createSeededRng(seed);
    const p = new Uint8Array(256);
    for (let i = 0; i < 256; i++) p[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = p[i];
      p[i] = p[j];
      p[j] = tmp;
    }
    this.perm = new Uint8Array(512);
    this.permMod12 = new Uint8Array(512);
    for (let i = 0; i < 512; i++) {
      const v = p[i & 255];
      this.perm[i] = v;
      this.permMod12[i] = v % 12;
    }
  }

  private gradDot(hashMod12: number, x: number, y: number, z: number): number {
    const g = GRAD3[hashMod12];
    return g[0] * x + g[1] * y + g[2] * z;
  }

  /** Smooth 3D Perlin gradient noise roughly in [-1, 1]. */
  noise3D(x: number, y: number, z: number): number {
    const X = Math.floor(x) & 255;
    const Y = Math.floor(y) & 255;
    const Z = Math.floor(z) & 255;

    const xf = x - Math.floor(x);
    const yf = y - Math.floor(y);
    const zf = z - Math.floor(z);

    const u = fade(xf);
    const v = fade(yf);
    const w = fade(zf);

    const p = this.perm;
    const pm = this.permMod12;

    const A = p[X] + Y;
    const AA = p[A] + Z;
    const AB = p[A + 1] + Z;
    const B = p[X + 1] + Y;
    const BA = p[B] + Z;
    const BB = p[B + 1] + Z;

    const x00 = lerp(
      this.gradDot(pm[AA], xf, yf, zf),
      this.gradDot(pm[BA], xf - 1, yf, zf),
      u,
    );
    const x10 = lerp(
      this.gradDot(pm[AB], xf, yf - 1, zf),
      this.gradDot(pm[BB], xf - 1, yf - 1, zf),
      u,
    );
    const x01 = lerp(
      this.gradDot(pm[AA + 1], xf, yf, zf - 1),
      this.gradDot(pm[BA + 1], xf - 1, yf, zf - 1),
      u,
    );
    const x11 = lerp(
      this.gradDot(pm[AB + 1], xf, yf - 1, zf - 1),
      this.gradDot(pm[BB + 1], xf - 1, yf - 1, zf - 1),
      u,
    );

    const y0 = lerp(x00, x10, v);
    const y1 = lerp(x01, x11, v);

    return lerp(y0, y1, w);
  }

  /** Multi-octave fractional Brownian motion in [-1, 1]. */
  fbm3D(
    x: number,
    y: number,
    z: number,
    octaves = 5,
    lacunarity = 2.05,
    gain = 0.5,
  ): number {
    let sum = 0;
    let amp = 1;
    let freq = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.noise3D(x * freq, y * freq, z * freq) * amp;
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return norm > 0 ? sum / norm : 0;
  }

  /** Ridged multifractal noise in [0, 1] ideal for mountain chains and tectonic seams. */
  ridged3D(
    x: number,
    y: number,
    z: number,
    octaves = 4,
    lacunarity = 2.15,
    gain = 0.52,
  ): number {
    let sum = 0;
    let amp = 0.5;
    let freq = 1;
    let weight = 1;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      let signal = 1.0 - Math.abs(this.noise3D(x * freq, y * freq, z * freq));
      signal = signal * signal * weight;
      weight = Math.min(1, Math.max(0, signal * 1.8));
      sum += signal * amp;
      norm += amp;
      freq *= lacunarity;
      amp *= gain;
    }
    return norm > 0 ? Math.min(1, Math.max(0, sum / norm)) : 0;
  }
}
