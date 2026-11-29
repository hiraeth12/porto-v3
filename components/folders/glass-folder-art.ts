export type ArtPreset = "aurora" | "ember" | "dusk" | "glacier" | "verdant";

export type ArtRecipe = {
  /** `marble` folds the colours through each other; `streak` pulls them into a long exposure. */
  style: "marble" | "streak";
  /** Two or more colours, in the order they appear through the field. */
  colors: string[];
  /** Size of the forms. Lower is larger and calmer. */
  scale?: number;
  /** How hard the field folds into itself. */
  warp?: number;
  /** Direction of the flow, in radians. */
  angle?: number;
  /** Specular highlight on the liquid surface, 0-1. */
  gloss?: number;
  /** Dark veins along the folds, 0-1. */
  veins?: number;
};

export type FolderArt = ArtPreset | ArtRecipe | "none";

export const ART_PRESETS: Record<ArtPreset, ArtRecipe> = {
  // a long exposure: blush, oxblood and steel pulled across the frame
  aurora: {
    style: "streak",
    colors: ["#f4efe9", "#e9c2b8", "#c2433f", "#2a1e2a", "#22395e", "#6f97c2", "#e5edf4"],
    scale: 0.7,
    warp: 1.4,
    angle: -0.62,
    gloss: 0.18,
    veins: 0,
  },
  // red ink folding through teal-black water
  ember: {
    style: "marble",
    colors: ["#07090c", "#16252c", "#3d5f68", "#1a1416", "#a3201a", "#ef4a2b", "#ff8a5c"],
    scale: 0.62,
    warp: 3.2,
    angle: -0.5,
    gloss: 0.55,
    veins: 0.6,
  },
  // plum and rust, swirled
  dusk: {
    style: "marble",
    colors: ["#120c18", "#3e2850", "#8f6c9c", "#2b1a24", "#b3502f", "#eab08a", "#fbe7d2"],
    scale: 0.75,
    warp: 3.6,
    angle: 0.8,
    gloss: 0.5,
    veins: 0.5,
  },
  // cold, pale, nearly white
  glacier: {
    style: "streak",
    colors: ["#f7f8fa", "#d9e2ea", "#9fb4c7", "#e8edf2", "#bccbd8", "#ffffff"],
    scale: 0.7,
    warp: 1.6,
    angle: 0.35,
    gloss: 0.25,
    veins: 0,
  },
  // moss and brass
  verdant: {
    style: "marble",
    colors: ["#070b08", "#173024", "#4f7a5a", "#141812", "#a7843a", "#e9cf87", "#fbf3d6"],
    scale: 0.7,
    warp: 3.4,
    angle: 2.1,
    gloss: 0.5,
    veins: 0.5,
  },
};

/** `#rgb` or `#rrggbb` to a triple. Anything unreadable comes back mid-grey. */
export function hexToRgb(hex: string): [number, number, number] {
  let h = hex.trim().replace(/^#/, "");
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  const n = /^[0-9a-f]{6}$/i.test(h) ? parseInt(h, 16) : 0x808080;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** A small, fast, seedable PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A stable small integer for a string, so a file's art follows its name. */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Seeded gradient noise, summed into fractal octaves with a rotation between each. */
function makeFbm(seed: number): (x: number, y: number, octaves: number) => number {
  const r = rng(seed);
  const perm = new Uint8Array(512);
  const grad = new Float32Array(512);
  const p: number[] = [];
  for (let i = 0; i < 256; i++) p.push(i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    const t = p[i];
    p[i] = p[j];
    p[j] = t;
  }
  for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
  for (let i = 0; i < 256; i++) {
    const a = r() * Math.PI * 2;
    grad[i * 2] = Math.cos(a);
    grad[i * 2 + 1] = Math.sin(a);
  }
  const noise = (x: number, y: number): number => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const X = xi & 255;
    const Y = yi & 255;
    const h00 = perm[X + perm[Y]] * 2;
    const h10 = perm[X + 1 + perm[Y]] * 2;
    const h01 = perm[X + perm[Y + 1]] * 2;
    const h11 = perm[X + 1 + perm[Y + 1]] * 2;
    const d00 = grad[h00] * xf + grad[h00 + 1] * yf;
    const d10 = grad[h10] * (xf - 1) + grad[h10 + 1] * yf;
    const d01 = grad[h01] * xf + grad[h01 + 1] * (yf - 1);
    const d11 = grad[h11] * (xf - 1) + grad[h11 + 1] * (yf - 1);
    const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    return d00 + u * (d10 - d00) + v * (d01 - d00 + u * (d11 - d01 - d10 + d00));
  };
  return (x, y, octaves) => {
    let sum = 0;
    let amp = 0.5;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x, y);
      const nx = 1.6 * x + 1.2 * y + 7.1;
      y = -1.2 * x + 1.6 * y + 3.3;
      x = nx;
      amp *= 0.5;
    }
    return sum;
  };
}

export type ArtJob = {
  width: number;
  height: number;
  /** RGBA, ready for `new ImageData(pixels, width, height)`. */
  pixels: Uint8ClampedArray;
  /** Paint up to `rows` more rows across staged passes. Returns true once finished. */
  step: (rows: number) => boolean;
};

/**
 * Multi-stage incremental artwork generator (used as main-thread fallback if
 * Web Workers are unavailable). Splits `field`, `upsample`, and `colorize`
 * into small row slices so no single call blocks the main thread.
 */
export function createArtJob(width: number, height: number, recipe: ArtRecipe, seed: number): ArtJob {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const colors = recipe.colors.length >= 2 ? recipe.colors : ["#111111", "#eeeeee"];
  const stops = colors.map((c, i) => ({ t: i / (colors.length - 1), c: hexToRgb(c) }));
  const scale = recipe.scale ?? 0.7;
  const warp = recipe.warp ?? 3;
  const gloss = recipe.gloss ?? 0.4;
  const veins = recipe.veins ?? 0;
  const streak = recipe.style === "streak";
  const fbm = makeFbm(seed * 977 + 13);
  const r = rng(seed + 1);
  const ox = r() * 50;
  const oy = r() * 50;
  const angle = (recipe.angle ?? 0) + (r() - 0.5) * 0.5;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const m = Math.min(w, h);
  const gw = Math.ceil(w / 2) + 3;
  const gh = Math.ceil(h / 2) + 3;
  const G = new Float32Array(gw * gh);
  const GQ = new Float32Array(gw * gh);
  const T = new Float32Array(w * gh);
  const F = new Float32Array(w * h);
  const Q = new Float32Array(w * h);
  const pixels = new Uint8ClampedArray(w * h * 4);

  let phase: 0 | 1 | 2 | 3 | 4 = 0;
  let row = 0;
  let lo = 0;
  let k = 1;
  let slope = 1;

  const cr = (a: number, b: number, c: number, d: number) => (-a + 9 * b + 9 * c - d) / 16;

  const fieldRow = (gy: number) => {
    for (let gx = 0; gx < gw; gx++) {
      const u = ((gx - 1) * 2 - w / 2) / m;
      const v = ((gy - 1) * 2 - h / 2) / m;
      let px = (u * ca - v * sa) * scale;
      let py = (u * sa + v * ca) * scale;
      if (streak) {
        px *= 0.14;
        py *= 2.2;
      }
      px += ox;
      py += oy;
      const qx = fbm(px, py, 3);
      const qy = fbm(px + 5.2, py + 1.3, 3);
      const rx = fbm(px + warp * qx + 1.7, py + warp * qy + 9.2, 3);
      const ry = fbm(px + warp * qx + 8.3, py + warp * qy + 2.8, 3);
      G[gy * gw + gx] = fbm(px + warp * rx, py + warp * ry, 4);
      GQ[gy * gw + gx] = Math.sqrt(qx * qx + qy * qy);
    }
  };

  const upsampleHorizRow = (gy: number) => {
    const rIdx = gy * gw;
    for (let x = 0; x < w; x++) {
      const c = (x >> 1) + 1;
      T[gy * w + x] = x & 1 ? cr(G[rIdx + c - 1], G[rIdx + c], G[rIdx + c + 1], G[rIdx + c + 2]) : G[rIdx + c];
    }
  };

  const upsampleVertRow = (y: number) => {
    const c = (y >> 1) + 1;
    for (let x = 0; x < w; x++) {
      F[y * w + x] =
        y & 1 ? cr(T[(c - 1) * w + x], T[c * w + x], T[(c + 1) * w + x], T[(c + 2) * w + x]) : T[c * w + x];
      const gx = (x >> 1) + 1;
      const q0 = GQ[c * gw + gx];
      const qx = x & 1 ? (q0 + GQ[c * gw + gx + 1]) / 2 : q0;
      const q1 =
        y & 1
          ? x & 1
            ? (GQ[(c + 1) * gw + gx] + GQ[(c + 1) * gw + gx + 1]) / 2
            : GQ[(c + 1) * gw + gx]
          : qx;
      Q[y * w + x] = (qx + q1) / 2;
    }
  };

  const initColorize = () => {
    const sample: number[] = [];
    const stride = Math.max(1, Math.floor(F.length / 4096));
    for (let i = 0; i < F.length; i += stride) sample.push(F[i]);
    sample.sort((a, b) => a - b);
    lo = sample[Math.floor(sample.length * 0.02)];
    const hi = sample[Math.floor(sample.length * 0.98)];
    k = 1 / (hi - lo || 1);
    slope = k * m * 0.012;
  };

  const colorizeRow = (y: number) => {
    const lx = -0.55;
    const ly = -0.65;
    const lz = 0.52;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let t = (F[i] - lo) * k;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      let j = 1;
      while (j < stops.length - 1 && stops[j].t < t) j++;
      const a = stops[j - 1];
      const b = stops[j];
      let f = (t - a.t) / (b.t - a.t || 1);
      f = f < 0 ? 0 : f > 1 ? 1 : f;
      f = f * f * (3 - 2 * f);
      const gx = (F[x < w - 1 ? i + 1 : i] - F[x > 0 ? i - 1 : i]) * slope;
      const gy = (F[y < h - 1 ? i + w : i] - F[y > 0 ? i - w : i]) * slope;
      const nd = (-gx * lx - gy * ly + lz) / Math.sqrt(gx * gx + gy * gy + 1);
      const spec = Math.pow(nd > 0 ? nd : 0, 24) * gloss * 255;
      const silk = 1 + 0.035 * Math.sin(t * 150 + Q[i] * 24);
      const vein = veins * Math.max(0, 1 - Math.abs(Q[i] - 0.42) * 14) * 0.6;
      const lit = (0.82 + 0.28 * nd) * silk * (1 - vein);
      pixels[i * 4] = (a.c[0] + (b.c[0] - a.c[0]) * f) * lit + spec;
      pixels[i * 4 + 1] = (a.c[1] + (b.c[1] - a.c[1]) * f) * lit + spec;
      pixels[i * 4 + 2] = (a.c[2] + (b.c[2] - a.c[2]) * f) * lit + spec;
      pixels[i * 4 + 3] = 255;
    }
  };

  const step = (rows: number): boolean => {
    const n = Math.max(1, rows);
    if (phase === 0) {
      const end = Math.min(gh, row + n);
      while (row < end) fieldRow(row++);
      if (row >= gh) {
        phase = 1;
        row = 0;
      }
      return false;
    }
    if (phase === 1) {
      const end = Math.min(gh, row + n * 6);
      while (row < end) upsampleHorizRow(row++);
      if (row >= gh) {
        phase = 2;
        row = 0;
      }
      return false;
    }
    if (phase === 2) {
      const end = Math.min(h, row + n * 6);
      while (row < end) upsampleVertRow(row++);
      if (row >= h) {
        initColorize();
        phase = 3;
        row = 0;
      }
      return false;
    }
    if (phase === 3) {
      const end = Math.min(h, row + n * 4);
      while (row < end) colorizeRow(row++);
      if (row >= h) {
        phase = 4;
        return true;
      }
      return false;
    }
    return true;
  };

  return { width: w, height: h, pixels, step };
}

/** Where a file sits in the fan: -1 ... 1 across the visible stack, 0 for one file. */
export function fanSlot(index: number, count: number): number {
  return count <= 1 ? 0 : (index / (count - 1)) * 2 - 1;
}

export function recipeOf(art: ArtPreset | ArtRecipe): ArtRecipe {
  return typeof art === "string" ? ART_PRESETS[art] : art;
}

// ---------------------------------------------------------------------------
// Off-main-thread Worker painter with prioritized scheduling + chunked fallback

export type PaintedArtSource = (ImageBitmap | HTMLCanvasElement) & {
  width: number;
  height: number;
};

const artCache = new Map<string, Promise<PaintedArtSource>>();

const WORKER_SOURCE = `
function hexToRgb(hex) {
  var h = String(hex || "").trim().replace(/^#/, "");
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  var n = /^[0-9a-f]{6}$/i.test(h) ? parseInt(h, 16) : 0x808080;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rng(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function makeFbm(seed) {
  var r = rng(seed);
  var perm = new Uint8Array(512);
  var grad = new Float32Array(512);
  var p = [];
  for (var i = 0; i < 256; i++) p.push(i);
  for (var i = 255; i > 0; i--) {
    var j = Math.floor(r() * (i + 1));
    var tmp = p[i]; p[i] = p[j]; p[j] = tmp;
  }
  for (var i = 0; i < 512; i++) perm[i] = p[i & 255];
  for (var i = 0; i < 256; i++) {
    var a = r() * Math.PI * 2;
    grad[i * 2] = Math.cos(a);
    grad[i * 2 + 1] = Math.sin(a);
  }
  function noise(x, y) {
    var xi = Math.floor(x), yi = Math.floor(y);
    var xf = x - xi, yf = y - yi;
    var X = xi & 255, Y = yi & 255;
    var h00 = perm[X + perm[Y]] * 2;
    var h10 = perm[X + 1 + perm[Y]] * 2;
    var h01 = perm[X + perm[Y + 1]] * 2;
    var h11 = perm[X + 1 + perm[Y + 1]] * 2;
    var d00 = grad[h00] * xf + grad[h00 + 1] * yf;
    var d10 = grad[h10] * (xf - 1) + grad[h10 + 1] * yf;
    var d01 = grad[h01] * xf + grad[h01 + 1] * (yf - 1);
    var d11 = grad[h11] * (xf - 1) + grad[h11 + 1] * (yf - 1);
    var u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
    var v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
    return d00 + u * (d10 - d00) + v * (d01 - d00 + u * (d11 - d01 - d10 + d00));
  }
  return function (x, y, octaves) {
    var sum = 0, amp = 0.5;
    for (var i = 0; i < octaves; i++) {
      sum += amp * noise(x, y);
      var nx = 1.6 * x + 1.2 * y + 7.1;
      y = -1.2 * x + 1.6 * y + 3.3;
      x = nx;
      amp *= 0.5;
    }
    return sum;
  };
}
function renderPixels(width, height, recipe, seed) {
  var w = Math.max(1, Math.round(width));
  var h = Math.max(1, Math.round(height));
  var colors = recipe.colors && recipe.colors.length >= 2 ? recipe.colors : ["#111111", "#eeeeee"];
  var stops = colors.map(function (c, i) { return { t: i / (colors.length - 1), c: hexToRgb(c) }; });
  var scale = recipe.scale != null ? recipe.scale : 0.7;
  var warp = recipe.warp != null ? recipe.warp : 3;
  var gloss = recipe.gloss != null ? recipe.gloss : 0.4;
  var veins = recipe.veins != null ? recipe.veins : 0;
  var streak = recipe.style === "streak";
  var fbm = makeFbm(seed * 977 + 13);
  var r = rng(seed + 1);
  var ox = r() * 50, oy = r() * 50;
  var angle = (recipe.angle != null ? recipe.angle : 0) + (r() - 0.5) * 0.5;
  var ca = Math.cos(angle), sa = Math.sin(angle);
  var m = Math.min(w, h);
  var gw = Math.ceil(w / 2) + 3, gh = Math.ceil(h / 2) + 3;
  var G = new Float32Array(gw * gh);
  var GQ = new Float32Array(gw * gh);
  for (var gy = 0; gy < gh; gy++) {
    for (var gx = 0; gx < gw; gx++) {
      var u = ((gx - 1) * 2 - w / 2) / m;
      var v = ((gy - 1) * 2 - h / 2) / m;
      var px = (u * ca - v * sa) * scale;
      var py = (u * sa + v * ca) * scale;
      if (streak) { px *= 0.14; py *= 2.2; }
      px += ox; py += oy;
      var qx = fbm(px, py, 3);
      var qy = fbm(px + 5.2, py + 1.3, 3);
      var rx = fbm(px + warp * qx + 1.7, py + warp * qy + 9.2, 3);
      var ry = fbm(px + warp * qx + 8.3, py + warp * qy + 2.8, 3);
      G[gy * gw + gx] = fbm(px + warp * rx, py + warp * ry, 4);
      GQ[gy * gw + gx] = Math.sqrt(qx * qx + qy * qy);
    }
  }
  function cr(a, b, c, d) { return (-a + 9 * b + 9 * c - d) / 16; }
  var T = new Float32Array(w * gh);
  for (var gy2 = 0; gy2 < gh; gy2++) {
    var rIdx = gy2 * gw;
    for (var x = 0; x < w; x++) {
      var c = (x >> 1) + 1;
      T[gy2 * w + x] = (x & 1) ? cr(G[rIdx + c - 1], G[rIdx + c], G[rIdx + c + 1], G[rIdx + c + 2]) : G[rIdx + c];
    }
  }
  var F = new Float32Array(w * h);
  var Q = new Float32Array(w * h);
  for (var y = 0; y < h; y++) {
    var c2 = (y >> 1) + 1;
    for (var x2 = 0; x2 < w; x2++) {
      F[y * w + x2] = (y & 1) ? cr(T[(c2 - 1) * w + x2], T[c2 * w + x2], T[(c2 + 1) * w + x2], T[(c2 + 2) * w + x2]) : T[c2 * w + x2];
      var gx2 = (x2 >> 1) + 1;
      var q0 = GQ[c2 * gw + gx2];
      var qx2 = (x2 & 1) ? (q0 + GQ[c2 * gw + gx2 + 1]) / 2 : q0;
      var q1 = (y & 1) ? ((x2 & 1) ? (GQ[(c2 + 1) * gw + gx2] + GQ[(c2 + 1) * gw + gx2 + 1]) / 2 : GQ[(c2 + 1) * gw + gx2]) : qx2;
      Q[y * w + x2] = (qx2 + q1) / 2;
    }
  }
  var sample = [];
  var stride = Math.max(1, Math.floor(F.length / 4096));
  for (var si = 0; si < F.length; si += stride) sample.push(F[si]);
  sample.sort(function (a, b) { return a - b; });
  var lo = sample[Math.floor(sample.length * 0.02)];
  var hi = sample[Math.floor(sample.length * 0.98)];
  var k = 1 / ((hi - lo) || 1);
  var lx = -0.55, ly = -0.65, lz = 0.52;
  var slope = k * m * 0.012;
  var pixels = new Uint8ClampedArray(w * h * 4);
  for (var py2 = 0; py2 < h; py2++) {
    for (var px2 = 0; px2 < w; px2++) {
      var idx = py2 * w + px2;
      var t = (F[idx] - lo) * k;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      var sj = 1;
      while (sj < stops.length - 1 && stops[sj].t < t) sj++;
      var sa0 = stops[sj - 1], sb0 = stops[sj];
      var f = (t - sa0.t) / ((sb0.t - sa0.t) || 1);
      f = f < 0 ? 0 : f > 1 ? 1 : f;
      f = f * f * (3 - 2 * f);
      var dx = (F[px2 < w - 1 ? idx + 1 : idx] - F[px2 > 0 ? idx - 1 : idx]) * slope;
      var dy = (F[py2 < h - 1 ? idx + w : idx] - F[py2 > 0 ? idx - w : idx]) * slope;
      var nd = (-dx * lx - dy * ly + lz) / Math.sqrt(dx * dx + dy * dy + 1);
      var spec = Math.pow(nd > 0 ? nd : 0, 24) * gloss * 255;
      var silk = 1 + 0.035 * Math.sin(t * 150 + Q[idx] * 24);
      var vein = veins * Math.max(0, 1 - Math.abs(Q[idx] - 0.42) * 14) * 0.6;
      var lit = (0.82 + 0.28 * nd) * silk * (1 - vein);
      pixels[idx * 4] = (sa0.c[0] + (sb0.c[0] - sa0.c[0]) * f) * lit + spec;
      pixels[idx * 4 + 1] = (sa0.c[1] + (sb0.c[1] - sa0.c[1]) * f) * lit + spec;
      pixels[idx * 4 + 2] = (sa0.c[2] + (sb0.c[2] - sa0.c[2]) * f) * lit + spec;
      pixels[idx * 4 + 3] = 255;
    }
  }
  return { w: w, h: h, pixels: pixels };
}
self.onmessage = function (e) {
  var d = e.data;
  var res = renderPixels(d.w, d.h, d.recipe, d.seed);
  if (typeof createImageBitmap === "function") {
    createImageBitmap(new ImageData(res.pixels, res.w, res.h)).then(
      function (bmp) {
        self.postMessage({ id: d.id, w: res.w, h: res.h, bitmap: bmp }, [bmp]);
      },
      function () {
        self.postMessage({ id: d.id, w: res.w, h: res.h, buffer: res.pixels.buffer }, [res.pixels.buffer]);
      }
    );
  } else {
    self.postMessage({ id: d.id, w: res.w, h: res.h, buffer: res.pixels.buffer }, [res.pixels.buffer]);
  }
};
`;

type WorkerTask = {
  id: number;
  w: number;
  h: number;
  recipe: ArtRecipe;
  seed: number;
  priority: number;
  done: (source: PaintedArtSource) => void;
};

let artWorker: Worker | null | false = null;
let nextTaskId = 1;
let workerBusy = false;
const workerQueue: WorkerTask[] = [];
const inflightById = new Map<number, WorkerTask>();

function pixelsToCanvas(pixels: Uint8ClampedArray, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")?.putImageData(
    new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, w, h),
    0,
    0,
  );
  return c;
}

function getArtWorker(): Worker | null {
  if (typeof window === "undefined") return null;
  if (artWorker === false) return null;
  if (artWorker) return artWorker;
  try {
    const blob = new Blob([WORKER_SOURCE], { type: "application/javascript" });
    const url = URL.createObjectURL(blob);
    const w = new Worker(url);
    URL.revokeObjectURL(url);
    w.onmessage = (e: MessageEvent<{ id: number; w: number; h: number; bitmap?: ImageBitmap; buffer?: ArrayBuffer }>) => {
      const msg = e.data;
      const task = inflightById.get(msg.id);
      inflightById.delete(msg.id);
      workerBusy = false;
      pumpWorkerQueue();
      if (!task) return;
      if (msg.bitmap) {
        task.done(msg.bitmap);
      } else if (msg.buffer) {
        task.done(pixelsToCanvas(new Uint8ClampedArray(msg.buffer), msg.w, msg.h));
      }
    };
    w.onerror = () => {
      artWorker = false;
      workerBusy = false;
      for (const task of inflightById.values()) {
        enqueueFallback(task.recipe, task.seed, task.w, task.h, task.priority, task.done);
      }
      inflightById.clear();
      while (workerQueue.length) {
        const task = workerQueue.shift()!;
        enqueueFallback(task.recipe, task.seed, task.w, task.h, task.priority, task.done);
      }
    };
    artWorker = w;
    return w;
  } catch {
    artWorker = false;
    return null;
  }
}

function pumpWorkerQueue(): void {
  if (workerBusy || workerQueue.length === 0) return;
  const worker = getArtWorker();
  if (!worker) return;
  const task = workerQueue.shift()!;
  workerBusy = true;
  inflightById.set(task.id, task);
  worker.postMessage({
    id: task.id,
    w: task.w,
    h: task.h,
    recipe: task.recipe,
    seed: task.seed,
  });
}

// Fallback main-thread queue (strictly <2.5ms per frame across all 4 stages)
const fallbackQueue: { job: ArtJob; priority: number; done: (c: PaintedArtSource) => void }[] = [];
let fallbackPumping = false;

function pumpFallback(): void {
  if (fallbackPumping) return;
  fallbackPumping = true;
  const tick = () => {
    const until = performance.now() + 2.5;
    while (fallbackQueue.length && performance.now() < until) {
      const head = fallbackQueue[0];
      if (head.job.step(2)) {
        fallbackQueue.shift();
        head.done(pixelsToCanvas(head.job.pixels, head.job.width, head.job.height));
      }
    }
    if (fallbackQueue.length) requestAnimationFrame(tick);
    else fallbackPumping = false;
  };
  requestAnimationFrame(tick);
}

function enqueueFallback(
  recipe: ArtRecipe,
  seed: number,
  w: number,
  h: number,
  priority: number,
  done: (c: PaintedArtSource) => void,
): void {
  let at = fallbackQueue.length;
  while (at > 1 && fallbackQueue[at - 1].priority > priority) at--;
  fallbackQueue.splice(at, 0, { job: createArtJob(w, h, recipe, seed), priority, done });
  pumpFallback();
}

/** Lower priority paints first: back panels (0) before front sheets (1) before back-folder sheets (2). */
export function paintFolderArt(
  recipe: ArtRecipe,
  seed: number,
  w: number,
  h: number,
  priority: number,
): Promise<PaintedArtSource> {
  const pw = Math.max(1, Math.round(w));
  const ph = Math.max(1, Math.round(h));
  const key = JSON.stringify([recipe, seed, pw, ph]);
  let p = artCache.get(key);
  if (!p) {
    p = new Promise<PaintedArtSource>((done) => {
      const worker = getArtWorker();
      if (worker) {
        const task: WorkerTask = {
          id: nextTaskId++,
          w: pw,
          h: ph,
          recipe,
          seed,
          priority,
          done,
        };
        let at = workerQueue.length;
        while (at > 0 && workerQueue[at - 1].priority > priority) at--;
        workerQueue.splice(at, 0, task);
        pumpWorkerQueue();
      } else {
        enqueueFallback(recipe, seed, pw, ph, priority, done);
      }
    });
    artCache.set(key, p);
  }
  return p;
}
