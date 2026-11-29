/**
 * Imperative scroll-driven controller behind <ScrollExpand>.
 *
 * Owns the smoothing requestAnimationFrame loop, scroll/resize listeners and
 * observers, and writes progress-driven styles straight to the DOM. The
 * component mounts it in an effect and destroys it on cleanup.
 */

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);

export const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
};

export interface ScrollExpandConfig {
  startWidth: number;
  startHeight: number;
  startRadius: number;
  endRadius: number;
  mediaZoom: number;
  mediaEndZoom: number;
  scrollDistance: number;
  holdDistance: number;
  smoothing: number;
  overlayScrim: number;
  useWindowScroll: boolean;
  enabled: boolean;
}

export type ScrollExpandMediaElement = HTMLImageElement & HTMLVideoElement;

export interface ScrollExpandNodes {
  frame: HTMLDivElement | null;
  media: ScrollExpandMediaElement | null;
  title: HTMLDivElement | null;
  overlay: HTMLDivElement | null;
  scrim: HTMLDivElement | null;
  hint: HTMLDivElement | null;
}

/** Progress bookkeeping shared between the controller and prop-sync updates. */
export interface ProgressMemo {
  last: number;
  revealed: boolean | null;
}

type TrackSizing = Pick<ScrollExpandConfig, 'enabled' | 'scrollDistance' | 'holdDistance'>;

/** Sizes the sticky stage and the scroll track for a given viewport height. */
export function sizeTrack(
  stage: HTMLDivElement,
  track: HTMLDivElement,
  stageH: number,
  { enabled, scrollDistance, holdDistance }: TrackSizing
): void {
  if (!enabled && scrollDistance <= 0 && holdDistance <= 0) {
    stage.style.height = 'auto';
    stage.style.minHeight = `${stageH}px`;
    track.style.height = 'auto';
    track.style.minHeight = `${stageH}px`;
    return;
  }
  stage.style.height = `${stageH}px`;
  stage.style.minHeight = `${stageH}px`;
  const trackH = stageH * (1 + Math.max(0, scrollDistance) + Math.max(0, holdDistance));
  track.style.height = `${trackH}px`;
  track.style.minHeight = `${trackH}px`;
}

/** Writes every progress-driven style for progress `p` (0 = collapsed, 1 = expanded). */
export function applyProgress(
  nodes: ScrollExpandNodes,
  c: ScrollExpandConfig,
  memo: ProgressMemo,
  p: number,
  force: boolean,
  onReveal?: (revealed: boolean) => void
): void {
  const clampedP = clamp(p, 0, 1);
  if (!force && Math.abs(clampedP - memo.last) < 0.0002) {
    return;
  }
  memo.last = clampedP;

  const { frame, media, title, overlay, scrim, hint } = nodes;
  if (!frame || !media) return;

  const e = smoothstep(0, 1, clampedP);

  const isExpanding = clampedP > 0.001 && clampedP < 0.999;

  if (clampedP >= 0.999 && c.endRadius <= 0.01) {
    frame.style.clipPath = 'none';
    frame.style.willChange = 'auto';
  } else {
    const w = c.startWidth + (100 - c.startWidth) * e;
    const h = c.startHeight + (100 - c.startHeight) * e;
    const ix = Math.max(0, (100 - w) / 2);
    const iy = Math.max(0, (100 - h) / 2);
    const r = c.startRadius + (c.endRadius - c.startRadius) * e;
    frame.style.clipPath = `inset(${iy.toFixed(3)}% ${ix.toFixed(3)}% ${iy.toFixed(3)}% ${ix.toFixed(3)}% round ${r.toFixed(2)}px)`;
    frame.style.willChange = isExpanding ? 'clip-path' : 'auto';
  }

  const scale =
    clampedP >= 0.999 ? c.mediaEndZoom : c.mediaZoom + (c.mediaEndZoom - c.mediaZoom) * e;
  media.style.transform = `scale(${scale.toFixed(4)})`;
  media.style.willChange = isExpanding ? 'transform' : 'auto';

  if (scrim) {
    scrim.style.opacity = `${(c.overlayScrim * e).toFixed(4)}`;
  }

  if (title) {
    const out = smoothstep(0.4, 0.88, clampedP);
    const titleOpacity = 1 - out;
    title.style.opacity = `${titleOpacity.toFixed(4)}`;
    title.style.visibility = titleOpacity <= 0.005 ? 'hidden' : 'visible';
    title.style.transform = `translate3d(0, ${(-28 * out).toFixed(2)}px, 0) scale(${(1 + 0.06 * out).toFixed(4)})`;
    title.style.willChange = clampedP > 0.35 && clampedP < 0.92 ? 'opacity, transform' : 'auto';
  }

  if (hint) {
    const gone = smoothstep(0, 0.12, clampedP);
    const hintOpacity = 1 - gone;
    hint.style.opacity = `${hintOpacity.toFixed(4)}`;
    hint.style.visibility = hintOpacity <= 0.005 ? 'hidden' : 'visible';
    hint.style.transform = `translate3d(0, ${(8 * gone).toFixed(2)}px, 0)`;
    hint.style.willChange = clampedP > 0.001 && clampedP < 0.15 ? 'opacity, transform' : 'auto';
  }

  if (overlay) {
    const inn = smoothstep(0.68, 1, clampedP);
    const visible = inn > 0.005;
    const interactive = inn >= 0.35;
    overlay.style.opacity = `${inn.toFixed(4)}`;
    overlay.style.transform = `translate3d(0, ${(18 * (1 - inn)).toFixed(2)}px, 0)`;
    overlay.style.visibility = visible ? 'visible' : 'hidden';
    overlay.style.pointerEvents = interactive ? 'auto' : 'none';
    overlay.style.willChange = clampedP > 0.64 && clampedP < 0.999 ? 'opacity, transform' : 'auto';
    overlay.setAttribute('aria-hidden', interactive ? 'false' : 'true');

    if (memo.revealed !== interactive) {
      memo.revealed = interactive;
      onReveal?.(interactive);
    }
  }
}

export interface ScrollExpandControllerOptions {
  root: HTMLDivElement;
  track: HTMLDivElement;
  stage: HTMLDivElement;
  mediaType: 'image' | 'video';
  useWindowScroll: boolean;
  memo: ProgressMemo;
  getNodes: () => ScrollExpandNodes;
  getConfig: () => ScrollExpandConfig;
  onReveal: (revealed: boolean) => void;
}

export interface ScrollExpandController {
  /** Current target progress read from the scroll position. */
  readProgress: () => number;
  destroy: () => void;
}

export function createScrollExpandController({
  root,
  track,
  stage,
  mediaType,
  useWindowScroll,
  memo,
  getNodes,
  getConfig,
  onReveal,
}: ScrollExpandControllerOptions): ScrollExpandController {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let raf = 0;
  let current = 0;
  let target = 0;
  let stageH = 0;
  let running = false;
  let inView = true;
  let lastTick = performance.now();

  const render = (p: number, force = false) => applyProgress(getNodes(), getConfig(), memo, p, force, onReveal);

  const measure = () => {
    const c = getConfig();
    stageH = c.useWindowScroll ? window.innerHeight : root.clientHeight;
    if (stageH <= 0) return;
    sizeTrack(stage, track, stageH, c);
    const w = root.clientWidth || stageH;
    stage.style.setProperty('--se-title-size', `${clamp(w * 0.075, 20, 84)}px`);
  };

  const readProgress = () => {
    const c = getConfig();
    if (!c.enabled) return 1;
    const span = stageH * Math.max(0.01, c.scrollDistance);
    if (c.useWindowScroll) {
      const top = track.getBoundingClientRect().top;
      return clamp(-top / span, 0, 1);
    }
    return clamp(root.scrollTop / span, 0, 1);
  };

  const tick = (now: number) => {
    const c = getConfig();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTick) / 1000));
    lastTick = now;
    const k = c.smoothing <= 0 ? 1 : 1 - Math.exp(-dt / Math.max(0.001, c.smoothing));
    current += (target - current) * k;
    if (Math.abs(target - current) < 0.0004) {
      current = target;
      running = false;
    }
    render(current);
    raf = running ? requestAnimationFrame(tick) : 0;
  };

  const kick = () => {
    if (running) return;
    running = true;
    lastTick = performance.now();
    if (!raf) raf = requestAnimationFrame(tick);
  };

  const onScroll = () => {
    const nextTarget = readProgress();
    if (!inView && Math.abs(nextTarget - memo.last) < 0.0002 && Math.abs(nextTarget - current) < 0.0002) {
      return;
    }
    target = nextTarget;
    const c = getConfig();
    if (c.smoothing <= 0 || reduceMotion || !c.enabled) {
      current = target;
      render(current);
      return;
    }
    if (Math.abs(target - current) < 0.0004 && Math.abs(target - memo.last) < 0.0002) {
      return;
    }
    kick();
  };

  const onResize = () => {
    measure();
    target = readProgress();
    current = target;
    render(current, true);
  };

  measure();
  target = readProgress();
  current = target;
  render(current, true);

  const scroller = useWindowScroll ? window : root;
  scroller.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);
  const ro = new ResizeObserver(onResize);
  ro.observe(root);

  let io: IntersectionObserver | null = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        inView = entry.isIntersecting;
        const media = getNodes().media;
        if (mediaType === 'video' && media) {
          if (inView && !reduceMotion) {
            media.play?.().catch(() => {});
          } else {
            media.pause?.();
          }
        }
        if (inView) {
          onScroll();
        }
      },
      { rootMargin: '250px 0px', threshold: 0 }
    );
    io.observe(root);
  }

  const destroy = () => {
    if (raf) cancelAnimationFrame(raf);
    scroller.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    ro.disconnect();
    io?.disconnect();
  };

  return { readProgress, destroy };
}
