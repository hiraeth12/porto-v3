import { fanSlot } from "./glass-folder-art";

/**
 * Imperative physics + gesture engine behind <FolderCardSwap>.
 *
 * Kept outside React on purpose: it runs a requestAnimationFrame loop, owns
 * pointer/observer listeners and writes styles straight to the DOM. The
 * component mounts it in a layout effect and destroys it on cleanup.
 */

type Axis = "x" | "y" | "z" | "r" | "p";
type Vec = { x: number; y: number };
type Pose = Record<Axis, number>;

export interface Bounds {
  width: number;
  height: number;
  originX: number;
  originY: number;
}

interface BoundsInput {
  width: number;
  height: number;
  cardDistance: number;
  verticalDistance: number;
  depth: number;
  skewAmount: number;
  visible: number;
  hoverSpread: number;
  headroom: number;
}

export interface Settings {
  width: number;
  height: number;
  dx: number;
  dy: number;
  dz: number;
  skew: number;
  visible: number;
  delay: number;
  autoplay: boolean;
  pauseOnHover: boolean;
  draggable: boolean;
  speed: number;
  bounce: number;
  parallax: number;
  hoverSpread: number;
  dim: number;
  activeFolderOpen: boolean;
  bounds: Bounds;
}

interface CardDomCache {
  transform: string;
  transition: string;
  zIndex: string;
  opacity: string;
  visibility: string;
  shadeOpacity: string;
  cursor: string;
  isFront: boolean | null;
}

interface DeckCard extends Pose {
  el: HTMLDivElement | null;
  shade: HTMLSpanElement | null;
  index: number;
  pos: number;
  from: number;
  hold: number;
  nudge: number;
  phase: "rest" | "exit" | "enter" | "drag";
  dir: Vec;
  tilt: number;
  top: number;
  under: boolean;
  v: Pose;
  cache: CardDomCache;
}

interface DragState {
  id: number;
  index: number;
  startX: number;
  startY: number;
  active: boolean;
  samples: { x: number; y: number; t: number }[];
}

interface EngineState {
  order: number[];
  raf: number;
  last: number;
  timer: number;
  queue: number[];
  layers: number;
  scale: number;
  lastBoundsWidth: number;
  lastStageOrigin: string;
  hovered: boolean;
  overCard: boolean;
  inView: boolean;
  drag: DragState | null;
  spread: number;
  spreadV: number;
  dragged: boolean;
  suppressClickUntil: number;
  autoplay: boolean;
  delay: number;
}

interface ShiftOptions {
  dir?: Vec;
  tilt?: number;
  velocity?: Vec;
}

export interface SwapApi {
  next: () => void;
  prev: () => void;
  goToIndex: (cardIndex: number) => void;
  refresh: () => void;
  syncSchedule: () => void;
}

interface MutableBox<T> {
  current: T;
}

export interface FolderSwapEngineOptions {
  root: HTMLDivElement;
  stage: HTMLDivElement;
  count: number;
  slots: MutableBox<(HTMLDivElement | null)[]>;
  shades: MutableBox<(HTMLSpanElement | null)[]>;
  settings: MutableBox<Settings>;
  reduceMotionPreferred: boolean;
  onOrderChange: (order: number[]) => void;
}

export interface FolderSwapEngine {
  api: SwapApi;
  destroy: () => void;
}

const PERSPECTIVE = 900;
const TAU = Math.PI * 2;
const STEP = 1 / 240;
const PAD_X = 24;
const PAD_BOTTOM = 14;
export const FAN_HEADROOM = 82;
const AXES: Axis[] = ["x", "y", "z", "r", "p"];
const DOWN: Vec = { x: 0, y: 1 };

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function resolveFanSlotDepth(position: number, visible: number): number {
  if (visible <= 1) return 0;
  const clamped = clamp(position, 0, visible - 1);
  const lo = Math.floor(clamped);
  const hi = Math.min(visible - 1, lo + 1);
  const frac = clamped - lo;
  const depthLo = ((fanSlot(lo, visible) + 1) * 0.5) * (visible - 1);
  const depthHi = ((fanSlot(hi, visible) + 1) * 0.5) * (visible - 1);
  return depthLo + (depthHi - depthLo) * frac;
}

export function computeStackBounds({
  width,
  height,
  cardDistance,
  verticalDistance,
  depth,
  skewAmount,
  visible,
  hoverSpread,
  headroom,
}: BoundsInput): Bounds {
  const slope = Math.tan((skewAmount * Math.PI) / 180);
  const spread = 1 + Math.max(0, hoverSpread);
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < visible; i++) {
    const d = resolveFanSlotDepth(i, visible);
    const scale = PERSPECTIVE / (PERSPECTIVE + d * depth);
    for (const u of [-width / 2, width / 2]) {
      for (const v of [-height / 2, height / 2]) {
        const x = (d * cardDistance * spread + u) * scale;
        const y = (-d * verticalDistance * spread + v + u * slope) * scale;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
  }

  return {
    width: Math.ceil(maxX - minX + PAD_X * 2),
    height: Math.ceil(maxY - minY + headroom + PAD_BOTTOM),
    originX: Math.round(PAD_X - minX),
    originY: Math.round(headroom - minY),
  };
}

function integratePose(
  card: DeckCard,
  target: Pose,
  omega: number,
  zeta: number,
  dt: number,
): void {
  const k = omega * omega;
  const d = 2 * zeta * omega;
  const steps = Math.max(1, Math.ceil(dt / STEP));
  const h = dt / steps;
  for (let i = 0; i < steps; i++) {
    for (const axis of AXES) {
      const velocity =
        card.v[axis] + (k * (target[axis] - card[axis]) - d * card.v[axis]) * h;
      card.v[axis] = velocity;
      card[axis] += velocity * h;
    }
  }
}

function integrateScalar(
  value: number,
  velocity: number,
  target: number,
  omega: number,
  zeta: number,
  dt: number,
): [number, number] {
  const k = omega * omega;
  const d = 2 * zeta * omega;
  const steps = Math.max(1, Math.ceil(dt / STEP));
  const h = dt / steps;
  let x = value;
  let v = velocity;
  for (let i = 0; i < steps; i++) {
    v += (k * (target - x) - d * v) * h;
    x += v * h;
  }
  return [x, v];
}

function isInteractiveFolderTarget(target: Element | null): boolean {
  if (!target) return false;
  return Boolean(
    target.closest(
      ".gf-sheet, .gf-key, .gf-menu, .gf-menu-item, .fcs-controls, .fcs-back-hit",
    ),
  );
}

function emptyDomCache(): CardDomCache {
  return {
    transform: "",
    transition: "__init__",
    zIndex: "",
    opacity: "__init__",
    visibility: "__init__",
    shadeOpacity: "",
    cursor: "__init__",
    isFront: null,
  };
}

export function createFolderSwapEngine({
  root,
  stage,
  count,
  slots: slotRefs,
  shades: shadeRefs,
  settings: settingsRef,
  reduceMotionPreferred,
  onOrderChange,
}: FolderSwapEngineOptions): FolderSwapEngine {
  const reducedMq =
    typeof window !== "undefined" && window.matchMedia
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;
  const checkReduced = () => reduceMotionPreferred || Boolean(reducedMq?.matches);

  const s0 = settingsRef.current;
  const deck = Array.from(
    { length: count },
    (_, index): DeckCard => ({
      el: slotRefs.current[index],
      shade: shadeRefs.current[index],
      index,
      pos: index,
      from: index,
      hold: 0,
      nudge: 0,
      phase: "rest",
      dir: { x: 0, y: 1 },
      tilt: 0,
      top: 0,
      under: false,
      x: 0,
      y: 0,
      z: 0,
      r: 0,
      p: index,
      v: { x: 0, y: 0, z: 0, r: 0, p: 0 },
      cache: emptyDomCache(),
    }),
  );

  const state: EngineState = {
    order: deck.map((card) => card.index),
    raf: 0,
    last: 0,
    timer: 0,
    queue: [],
    layers: 0,
    scale: -1,
    lastBoundsWidth: -1,
    lastStageOrigin: "",
    hovered: false,
    overCard: false,
    inView: true,
    drag: null,
    spread: 0,
    spreadV: 0,
    dragged: false,
    suppressClickUntil: 0,
    autoplay: s0.autoplay,
    delay: s0.delay,
  };

  const slot = (position: number, s: Settings): Pose => {
    const q = resolveFanSlotDepth(position, s.visible);
    const spread = 1 + state.spread;
    return {
      x: q * s.dx * spread,
      y: -q * s.dy * spread,
      z: -q * s.dz,
      r: 0,
      p: q,
    };
  };

  const clearance = (s: Settings, dir: Vec) =>
    (Math.abs(dir.x) * s.width + Math.abs(dir.y) * s.height) * 0.28 + 14;

  const targetOf = (card: DeckCard, s: Settings, time: number): Pose => {
    if (card.phase === "exit") {
      const base = slot(0, s);
      const reach = clearance(s, card.dir) * 1.22;
      return {
        x: base.x + card.dir.x * reach,
        y: base.y + card.dir.y * reach,
        z: base.z,
        r: card.tilt,
        p: 0.35,
      };
    }
    if (card.phase === "enter") {
      const base = slot(0, s);
      const reach = clearance(s, DOWN) * 1.22;
      return {
        x: base.x - 28,
        y: base.y + reach,
        z: base.z,
        r: -2.5,
        p: card.p,
      };
    }
    const position = (time < card.hold ? card.from : card.pos) + card.nudge;
    return slot(Math.max(0, position), s);
  };

  const layerOf = (card: DeckCard) => {
    if (card.top) return 1000 + card.top;
    if (card.under) return 1;
    return 10 + (count - card.pos) * 2;
  };

  const write = (card: DeckCard, s: Settings, reduce: boolean) => {
    const { el, shade, cache } = card;
    if (!el) return;

    const depthRatio = clamp(card.p / Math.max(1, s.visible - 1), 0, 1);
    const cardSkew = reduce ? 0 : s.skew;
    const perspScale = PERSPECTIVE / Math.max(180, PERSPECTIVE - card.z);

    let nextTransform: string;
    let nextTransition: string;
    if (reduce) {
      const target = slot(card.pos, s);
      const targetScale = PERSPECTIVE / Math.max(180, PERSPECTIVE - target.z);
      nextTransform = `translate3d(${target.x.toFixed(1)}px, ${target.y.toFixed(1)}px, 0px) scale(${targetScale.toFixed(4)})`;
      nextTransition = "opacity 160ms ease, transform 160ms ease";
    } else {
      nextTransform = `translate3d(${card.x.toFixed(2)}px, ${card.y.toFixed(2)}px, 0px) scale(${perspScale.toFixed(4)}) rotate(${card.r.toFixed(3)}deg) skewY(${cardSkew.toFixed(3)}deg)`;
      nextTransition = "";
    }

    if (cache.transform !== nextTransform) {
      cache.transform = nextTransform;
      el.style.transform = nextTransform;
    }
    if (cache.transition !== nextTransition) {
      cache.transition = nextTransition;
      el.style.transition = nextTransition;
    }

    const nextZ = String(layerOf(card));
    if (cache.zIndex !== nextZ) {
      cache.zIndex = nextZ;
      el.style.zIndex = nextZ;
    }

    const fade = clamp(s.visible - card.p, 0, 1);
    const nextOpacity = fade < 1 ? fade.toFixed(3) : "";
    if (cache.opacity !== nextOpacity) {
      cache.opacity = nextOpacity;
      el.style.opacity = nextOpacity;
    }

    const nextVisibility = fade <= 0.001 ? "hidden" : "";
    if (cache.visibility !== nextVisibility) {
      cache.visibility = nextVisibility;
      el.style.visibility = nextVisibility;
    }

    if (shade) {
      const nextShade = (s.dim * 0.58 * depthRatio).toFixed(3);
      if (cache.shadeOpacity !== nextShade) {
        cache.shadeOpacity = nextShade;
        shade.style.opacity = nextShade;
      }
    }

    const nextCursor =
      card.phase === "drag"
        ? "grabbing"
        : card.pos > 0
          ? "pointer"
          : s.draggable
            ? "grab"
            : "";
    if (cache.cursor !== nextCursor) {
      cache.cursor = nextCursor;
      el.style.cursor = nextCursor;
    }

    const isFront = card.pos === 0;
    if (cache.isFront !== isFront) {
      cache.isFront = isFront;
      if (isFront) el.setAttribute("data-front", "");
      else el.removeAttribute("data-front");
    }
  };

  const writeStage = (s: Settings) => {
    const nextOrigin = `${s.bounds.originX.toFixed(2)}px ${s.bounds.originY.toFixed(2)}px`;
    if (state.lastStageOrigin !== nextOrigin) {
      state.lastStageOrigin = nextOrigin;
      stage.style.perspectiveOrigin = nextOrigin;
    }
  };

  const setActiveWillChange = (active: boolean) => {
    const val = active ? "transform" : "";
    for (const card of deck) {
      if (card.el && card.el.style.willChange !== val) {
        card.el.style.willChange = val;
      }
    }
  };

  const frame = (time: number) => {
    state.raf = 0;
    const s = settingsRef.current;
    const reduce = checkReduced();
    const dt = state.last ? Math.min(0.05, (time - state.last) / 1000) : 1 / 60;
    state.last = time;
    const spd = s.speed;
    const restOmega = TAU * 2.1 * spd;
    const restZeta = reduce ? 1 : 1 - 0.65 * s.bounce;
    const exitOmega = TAU * 3.1 * spd;
    let busy = false;

    const spreadTarget = state.hovered && !reduce ? s.hoverSpread : 0;
    if (
      Math.abs(state.spread - spreadTarget) > 0.001 ||
      Math.abs(state.spreadV) > 0.001
    ) {
      [state.spread, state.spreadV] = integrateScalar(
        state.spread,
        state.spreadV,
        spreadTarget,
        TAU * 1.4,
        0.9,
        dt,
      );
      busy = true;
    } else {
      state.spread = spreadTarget;
      state.spreadV = 0;
    }

    writeStage(s);

    for (const card of deck) {
      if (card.phase === "drag") {
        busy = true;
        write(card, s, reduce);
        continue;
      }
      if (reduce) {
        card.phase = "rest";
        card.top = 0;
        card.under = false;
        card.hold = 0;
        Object.assign(card, slot(card.pos, s));
        card.v = { x: 0, y: 0, z: 0, r: 0, p: 0 };
        write(card, s, true);
        continue;
      }
      const target = targetOf(card, s, time);
      const moving = card.phase === "exit" || card.phase === "enter";
      integratePose(
        card,
        target,
        moving ? exitOmega : restOmega,
        moving ? 1 : restZeta,
        dt,
      );
      if (card.phase === "exit") {
        const base = slot(0, s);
        const travelled = Math.hypot(card.x - base.x, card.y - base.y);
        if (travelled >= clearance(s, card.dir)) {
          card.phase = "rest";
          card.top = 0;
          card.hold = 0;
        }
      } else if (card.phase === "enter") {
        const base = slot(0, s);
        const travelled = Math.hypot(card.x - base.x, card.y - base.y);
        if (travelled >= clearance(s, DOWN)) {
          card.phase = "rest";
          card.under = false;
          card.hold = 0;
        }
      }
      if (card.hold > time || card.phase !== "rest") busy = true;
      for (const axis of AXES) {
        const limit = axis === "p" ? 0.002 : 0.04;
        if (
          Math.abs(target[axis] - card[axis]) > limit ||
          Math.abs(card.v[axis]) > limit
        ) {
          busy = true;
        } else if (card.phase === "rest" && time >= card.hold) {
          card[axis] = target[axis];
          card.v[axis] = 0;
        }
      }
      write(card, s, false);
    }

    if (busy) {
      state.raf = requestAnimationFrame(frame);
    } else {
      state.last = 0;
      setActiveWillChange(false);
      for (const card of deck) {
        if (card.top && card.phase === "rest") card.top = 0;
      }
    }
  };

  const wake = () => {
    if (!state.raf) {
      setActiveWillChange(true);
      state.raf = requestAnimationFrame(frame);
    }
  };

  const paused = () => {
    const s = settingsRef.current;
    return (
      !s.autoplay ||
      count < 2 ||
      s.activeFolderOpen ||
      (s.pauseOnHover && state.overCard) ||
      state.drag !== null ||
      !state.inView ||
      document.visibilityState === "hidden"
    );
  };

  const schedule = () => {
    if (state.timer) {
      window.clearTimeout(state.timer);
      state.timer = 0;
    }
    if (paused()) return;
    state.timer = window.setTimeout(
      () => {
        state.timer = 0;
        shift(1);
      },
      Math.max(400, settingsRef.current.delay),
    );
  };

  const settleOrder = (time: number, stagger: number) => {
    state.order.forEach((index, position) => {
      const card = deck[index];
      if (card.pos === position) return;
      card.from = card.pos;
      card.pos = position;
      card.hold = time + Math.max(0, position) * stagger;
    });
  };

  const shift = (direction: number, options: ShiftOptions = {}) => {
    if (count < 2) return;
    const s = settingsRef.current;
    const reduce = checkReduced();
    const time = performance.now();
    const stagger = 0.05 / s.speed;

    if (direction > 0) {
      const front = deck[state.order[0]];
      state.order = [...state.order.slice(1), front.index];
      settleOrder(time, reduce ? 0 : stagger * 1000);
      if (!reduce) {
        front.phase = "exit";
        front.dir = options.dir ?? { x: -0.36, y: 0.933 };
        front.tilt = options.tilt ?? -3.2;
        front.top = ++state.layers;
        front.under = false;
        front.nudge = 0;
        front.hold = 0;
        if (options.velocity) {
          front.v.x = options.velocity.x;
          front.v.y = options.velocity.y;
        }
      }
    } else {
      const back = deck[state.order[count - 1]];
      state.order = [back.index, ...state.order.slice(0, count - 1)];
      settleOrder(time, reduce ? 0 : stagger * 1000);
      if (!reduce) {
        back.phase = "enter";
        back.top = 0;
        back.under = true;
        back.nudge = 0;
        back.hold = 0;
      }
    }

    deck.forEach((card) => {
      if (card.phase === "rest") card.nudge = 0;
    });
    onOrderChange([...state.order]);
    wake();
    schedule();
  };

  const goToPosition = (position: number) => {
    if (position <= 0) return;
    state.queue.forEach(window.clearTimeout);
    state.queue = [];
    if (checkReduced()) {
      for (let i = 0; i < position; i++) shift(1);
      return;
    }
    const gap = 110 / settingsRef.current.speed;
    for (let i = 0; i < position; i++) {
      state.queue.push(window.setTimeout(() => shift(1), i * gap));
    }
  };

  const goToIndex = (cardIndex: number) => {
    const pos = state.order.indexOf(cardIndex);
    if (pos > 0) goToPosition(pos);
  };

  const applyScale = (widthPx: number) => {
    const s = settingsRef.current;
    const rawScale = widthPx > 0 ? Math.min(1, widthPx / s.bounds.width) : 1;
    const nextScale = rawScale > 0 ? rawScale : 1;
    if (
      Math.abs(nextScale - state.scale) < 0.0002 &&
      s.bounds.width === state.lastBoundsWidth
    ) {
      return;
    }
    state.scale = nextScale;
    state.lastBoundsWidth = s.bounds.width;
    stage.style.transform = `translate(-50%, -50%) scale(${nextScale.toFixed(4)})`;
  };

  const fit = () => {
    applyScale(root.clientWidth);
  };

  const onMove = (event: PointerEvent) => {
    const s = settingsRef.current;
    if (event.pointerType !== "touch") {
      const wasHovered = state.hovered;
      state.hovered = true;
      if (s.autoplay && s.pauseOnHover) {
        const overCard = Boolean(
          (event.target as Element | null)?.closest?.("[data-swap-index]"),
        );
        if (overCard !== state.overCard) {
          state.overCard = overCard;
          schedule();
        }
      }
      if (!wasHovered && s.hoverSpread > 0) {
        wake();
      }
    }

    const drag = state.drag;
    if (!drag || drag.id !== event.pointerId) return;
    if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
      state.drag = null;
      return;
    }
    const scaleFactor = state.scale > 0 ? state.scale : 1;
    const dx = (event.clientX - drag.startX) / scaleFactor;
    const dy = (event.clientY - drag.startY) / scaleFactor;
    if (!drag.active) {
      if (Math.hypot(dx, dy) < 6) return;
      drag.active = true;
      state.dragged = true;
      state.suppressClickUntil = performance.now() + 360;
      const card = deck[drag.index];
      card.phase = "drag";
      card.v = { x: 0, y: 0, z: 0, r: 0, p: 0 };
      root.setPointerCapture?.(event.pointerId);
    }
    const card = deck[drag.index];
    const base = slot(0, s);
    card.x = base.x + dx;
    card.y = base.y + dy;
    card.z = base.z;
    card.r = clamp(dx * 0.035, -9, 9);
    card.p = 0;
    const time = performance.now();
    drag.samples.push({ x: card.x, y: card.y, t: time });
    while (drag.samples.length > 2 && time - drag.samples[0].t > 90) {
      drag.samples.shift();
    }
    const progress = clamp(
      Math.hypot(dx, dy) / (Math.min(s.width, s.height) * 0.28),
      0,
      1,
    );
    const next = deck[state.order[1]];
    if (next && next.phase === "rest") next.nudge = -0.22 * progress;
    wake();
  };

  const onLeave = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    if (state.drag?.active) return;
    const s = settingsRef.current;
    state.hovered = false;
    state.overCard = false;
    if (s.autoplay) schedule();
    if (s.hoverSpread > 0 || Math.abs(state.spread) > 0.001) {
      wake();
    }
  };

  const onDown = (event: PointerEvent) => {
    const s = settingsRef.current;
    state.dragged = false;
    if (!s.draggable || event.button > 0 || count < 2) return;
    const targetEl = event.target as Element | null;
    if (isInteractiveFolderTarget(targetEl)) return;
    const slotEl = targetEl?.closest?.("[data-swap-index]");
    if (!slotEl || !root.contains(slotEl)) return;
    const index = Number(slotEl.getAttribute("data-swap-index"));
    if (index !== state.order[0] || deck[index].phase !== "rest") return;
    state.drag = {
      id: event.pointerId,
      index,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
      samples: [],
    };
    if (s.autoplay) schedule();
  };

  const onUp = (event: PointerEvent) => {
    const drag = state.drag;
    if (!drag || drag.id !== event.pointerId) return;
    state.drag = null;
    if (!drag.active) {
      if (settingsRef.current.autoplay) schedule();
      return;
    }
    state.suppressClickUntil = performance.now() + 320;
    root.releasePointerCapture?.(event.pointerId);
    const s = settingsRef.current;
    const card = deck[drag.index];
    const base = slot(0, s);
    const first = drag.samples[0];
    const lastSample = drag.samples[drag.samples.length - 1];
    const span =
      first && lastSample
        ? Math.max(0.016, (lastSample.t - first.t) / 1000)
        : 1;
    const velocity =
      first && lastSample && lastSample !== first
        ? {
            x: (lastSample.x - first.x) / span,
            y: (lastSample.y - first.y) / span,
          }
        : { x: 0, y: 0 };
    const offset = { x: card.x - base.x, y: card.y - base.y };
    const distance = Math.hypot(offset.x, offset.y);
    const fling = Math.hypot(velocity.x, velocity.y);
    const next = deck[state.order[1]];
    if (next) next.nudge = 0;

    if (
      event.type !== "pointercancel" &&
      (distance > Math.min(s.width, s.height) * 0.26 || fling > 650)
    ) {
      const aim = {
        x: offset.x + velocity.x * 0.12,
        y: offset.y + velocity.y * 0.12,
      };
      const length = Math.hypot(aim.x, aim.y) || 1;
      card.phase = "rest";
      shift(1, {
        dir: { x: aim.x / length, y: aim.y / length },
        tilt: card.r,
        velocity,
      });
    } else {
      card.phase = "rest";
      card.v.x = velocity.x;
      card.v.y = velocity.y;
      wake();
      if (s.autoplay) schedule();
    }
  };

  const onClickCapture = (event: MouseEvent) => {
    if (state.dragged || performance.now() < state.suppressClickUntil) {
      state.dragged = false;
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const onClick = (event: MouseEvent) => {
    if (state.dragged || performance.now() < state.suppressClickUntil) {
      state.dragged = false;
      return;
    }
    const targetEl = event.target as Element | null;
    if (isInteractiveFolderTarget(targetEl)) return;
    if (targetEl?.closest?.(".gf-hit")) return;

    const slotEl = targetEl?.closest?.("[data-swap-index]");
    if (!slotEl || !root.contains(slotEl)) return;
    const index = Number(slotEl.getAttribute("data-swap-index"));
    const position = state.order.indexOf(index);
    if (position > 0) {
      goToPosition(position);
    }
  };

  const onVisibility = () => schedule();

  const api: SwapApi = {
    next: () => shift(1),
    prev: () => shift(-1),
    goToIndex,
    syncSchedule: () => {
      const s = settingsRef.current;
      state.autoplay = s.autoplay;
      state.delay = s.delay;
      schedule();
    },
    refresh: () => {
      const s = settingsRef.current;
      const reduce = checkReduced();
      deck.forEach((card) => {
        if (card.el !== slotRefs.current[card.index]) {
          card.el = slotRefs.current[card.index];
          card.cache = emptyDomCache();
        }
        card.shade = shadeRefs.current[card.index];
        write(card, s, reduce);
      });
      writeStage(s);
      if (s.autoplay !== state.autoplay || s.delay !== state.delay) {
        state.autoplay = s.autoplay;
        state.delay = s.delay;
        schedule();
      }
      fit();
    },
  };

  const reduceInit = checkReduced();
  deck.forEach((card) => {
    Object.assign(card, slot(card.pos, s0));
  });
  fit();
  writeStage(s0);
  deck.forEach((card) => write(card, s0, reduceInit));

  const resizeObserver = new ResizeObserver((entries) => {
    const entry = entries[0];
    const widthPx = entry?.contentRect ? entry.contentRect.width : root.clientWidth;
    applyScale(widthPx);
  });
  resizeObserver.observe(root);

  const intersectionObserver = new IntersectionObserver((entries) => {
    state.inView = entries[entries.length - 1]?.isIntersecting ?? true;
    if (settingsRef.current.autoplay) schedule();
  });
  intersectionObserver.observe(root);

  root.addEventListener("pointermove", onMove, { passive: true });
  root.addEventListener("pointerleave", onLeave, { passive: true });
  root.addEventListener("pointerdown", onDown);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  root.addEventListener("click", onClickCapture, true);
  root.addEventListener("click", onClick);
  document.addEventListener("visibilitychange", onVisibility);
  schedule();

  const destroy = () => {
    cancelAnimationFrame(state.raf);
    setActiveWillChange(false);
    window.clearTimeout(state.timer);
    state.queue.forEach(window.clearTimeout);
    resizeObserver.disconnect();
    intersectionObserver.disconnect();
    root.removeEventListener("pointermove", onMove);
    root.removeEventListener("pointerleave", onLeave);
    root.removeEventListener("pointerdown", onDown);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    root.removeEventListener("click", onClickCapture, true);
    root.removeEventListener("click", onClick);
    document.removeEventListener("visibilitychange", onVisibility);
  };

  return { api, destroy };
}
