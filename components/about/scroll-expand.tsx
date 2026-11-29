'use client';

import { useEffect, useRef } from 'react';
import type { CSSProperties, ReactNode, Ref } from 'react';
import {
  applyProgress,
  createScrollExpandController,
  sizeTrack,
  type ProgressMemo,
  type ScrollExpandConfig,
  type ScrollExpandController,
  type ScrollExpandMediaElement,
  type ScrollExpandNodes,
} from './scroll-expand-controller';

export interface ScrollExpandProps {
  src?: string;
  mediaType?: 'image' | 'video';
  poster?: string;
  alt?: string;
  title?: string;
  scrollHint?: string;
  startWidth?: number;
  startHeight?: number;
  startRadius?: number;
  endRadius?: number;
  mediaZoom?: number;
  mediaEndZoom?: number;
  scrollDistance?: number;
  holdDistance?: number;
  smoothing?: number;
  overlayScrim?: number;
  useWindowScroll?: boolean;
  enabled?: boolean;
  mediaLoading?: 'eager' | 'lazy';
  mediaDecoding?: 'async' | 'sync' | 'auto';
  mediaPosition?: string;
  contentClassName?: string;
  onRevealChange?: (revealed: boolean) => void;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
  [key: string]: unknown;
}

const MEDIA_CLASS = 'absolute inset-0 w-full h-full object-cover origin-center select-none';
const SCROLLER_CLASS =
  'overflow-y-auto overflow-x-hidden overscroll-contain [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden';
const HIDDEN_STYLE: CSSProperties = { opacity: 0, visibility: 'hidden' };

/**
 * Wires the imperative scroll controller to React: owns the element refs,
 * mounts the controller, and pushes prop changes into it after commit.
 */
function useScrollExpand(
  config: ScrollExpandConfig,
  mediaType: 'image' | 'video',
  onRevealChange: ((revealed: boolean) => void) | undefined
) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const mediaRef = useRef<ScrollExpandMediaElement>(null);
  const titleRef = useRef<HTMLDivElement | null>(null);
  const overlayRef = useRef<HTMLDivElement | null>(null);
  const scrimRef = useRef<HTMLDivElement | null>(null);
  const hintRef = useRef<HTMLDivElement | null>(null);

  const onRevealChangeRef = useRef(onRevealChange);
  const memoRef = useRef<ProgressMemo>({ last: -1, revealed: null });
  const configRef = useRef<ScrollExpandConfig>(config);
  const controllerRef = useRef<ScrollExpandController | null>(null);

  const {
    startWidth,
    startHeight,
    startRadius,
    endRadius,
    mediaZoom,
    mediaEndZoom,
    scrollDistance,
    holdDistance,
    smoothing,
    overlayScrim,
    useWindowScroll,
    enabled,
  } = config;

  useEffect(() => {
    const root = rootRef.current;
    const track = trackRef.current;
    const stage = stageRef.current;
    if (!root || !track || !stage) return;

    const getNodes = (): ScrollExpandNodes => ({
      frame: frameRef.current,
      media: mediaRef.current,
      title: titleRef.current,
      overlay: overlayRef.current,
      scrim: scrimRef.current,
      hint: hintRef.current,
    });

    const controller = createScrollExpandController({
      root,
      track,
      stage,
      mediaType,
      useWindowScroll,
      memo: memoRef.current,
      getNodes,
      getConfig: () => configRef.current,
      onReveal: (revealed) => onRevealChangeRef.current?.(revealed),
    });
    controllerRef.current = controller;

    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
  }, [mediaType, useWindowScroll]);

  useEffect(() => {
    onRevealChangeRef.current = onRevealChange;
    const next: ScrollExpandConfig = {
      startWidth,
      startHeight,
      startRadius,
      endRadius,
      mediaZoom,
      mediaEndZoom,
      scrollDistance,
      holdDistance,
      smoothing,
      overlayScrim,
      useWindowScroll,
      enabled,
    };
    configRef.current = next;

    const root = rootRef.current;
    const track = trackRef.current;
    const stage = stageRef.current;
    if (!root || !track || !stage) return;

    const stageH = useWindowScroll ? window.innerHeight : root.clientHeight;
    if (stageH > 0) sizeTrack(stage, track, stageH, next);

    applyProgress(
      {
        frame: frameRef.current,
        media: mediaRef.current,
        title: titleRef.current,
        overlay: overlayRef.current,
        scrim: scrimRef.current,
        hint: hintRef.current,
      },
      next,
      memoRef.current,
      controllerRef.current?.readProgress() ?? 0,
      true,
      (revealed) => onRevealChangeRef.current?.(revealed)
    );
  }, [
    enabled,
    endRadius,
    holdDistance,
    mediaZoom,
    mediaEndZoom,
    onRevealChange,
    overlayScrim,
    scrollDistance,
    smoothing,
    startHeight,
    startRadius,
    startWidth,
    useWindowScroll,
  ]);

  return { rootRef, trackRef, stageRef, frameRef, mediaRef, titleRef, overlayRef, scrimRef, hintRef };
}

interface InitialStyleInput {
  enabled: boolean;
  startWidth: number;
  startHeight: number;
  startRadius: number;
  endRadius: number;
  mediaZoom: number;
  mediaEndZoom: number;
  mediaPosition?: string;
  scrollDistance: number;
  holdDistance: number;
  useWindowScroll: boolean;
}

/** Server-safe first-paint styles, before the controller takes over. */
function getInitialStyles({
  enabled,
  startWidth,
  startHeight,
  startRadius,
  endRadius,
  mediaZoom,
  mediaEndZoom,
  mediaPosition,
  scrollDistance,
  holdDistance,
  useWindowScroll,
}: InitialStyleInput) {
  const initialIx = enabled ? Math.max(0, (100 - startWidth) / 2) : 0;
  const initialIy = enabled ? Math.max(0, (100 - startHeight) / 2) : 0;
  const initialRadius = enabled ? startRadius : endRadius;
  const clipPath =
    !enabled && endRadius <= 0.01
      ? 'none'
      : `inset(${initialIy}% ${initialIx}% ${initialIy}% ${initialIx}% round ${initialRadius}px)`;
  const media: CSSProperties = {
    transform: `scale(${enabled ? mediaZoom : mediaEndZoom})`,
    ...(mediaPosition ? { objectPosition: mediaPosition, transformOrigin: `center ${mediaPosition.split(' ')[1] || 'center'}` } : {}),
  };

  const collapsedTrack = !enabled && scrollDistance <= 0 && holdDistance <= 0;

  const track: CSSProperties | undefined = useWindowScroll
    ? {
        minHeight: collapsedTrack
          ? '100svh'
          : `calc(100svh * ${1 + Math.max(0, scrollDistance) + Math.max(0, holdDistance)})`,
      }
    : undefined;

  const stage: CSSProperties | undefined = useWindowScroll
    ? {
        minHeight: '100svh',
        height: collapsedTrack ? 'auto' : '100svh',
      }
    : undefined;

  const overlay: CSSProperties = enabled
    ? {
        opacity: 0,
        transform: 'translate3d(0, 18px, 0)',
        visibility: 'hidden',
        pointerEvents: 'none',
      }
    : {
        opacity: 1,
        transform: 'translate3d(0, 0, 0)',
        visibility: 'visible',
        pointerEvents: 'auto',
      };

  return { clipPath, media, track, stage, overlay };
}

interface ScrollExpandMediaProps {
  ref: Ref<ScrollExpandMediaElement>;
  mediaType: 'image' | 'video';
  src: string;
  poster: string;
  alt: string;
  loading: 'eager' | 'lazy';
  decoding: 'async' | 'sync' | 'auto';
  style: CSSProperties;
}

function ScrollExpandMedia({ ref, mediaType, src, poster, alt, loading, decoding, style }: ScrollExpandMediaProps) {
  if (mediaType === 'video') {
    return (
      <video
        ref={ref}
        className={MEDIA_CLASS}
        style={style}
        src={src}
        poster={poster}
        autoPlay
        muted
        loop
        playsInline
        preload="none"
      />
    );
  }
  return (
    <img
      ref={ref}
      className={MEDIA_CLASS}
      style={style}
      src={src}
      alt={alt}
      loading={loading}
      decoding={decoding}
      draggable={false}
    />
  );
}

const ScrollExpand: React.FC<ScrollExpandProps> = ({
  src = '',
  mediaType = 'image',
  poster = '',
  alt = '',
  title = '',
  scrollHint = '',
  startWidth = 42,
  startHeight = 58,
  startRadius = 24,
  endRadius = 0,
  mediaZoom = 1.35,
  mediaEndZoom = 1,
  scrollDistance = 1.2,
  holdDistance = 0.35,
  smoothing = 0.1,
  overlayScrim = 0.45,
  useWindowScroll = false,
  enabled = true,
  mediaLoading = 'eager',
  mediaDecoding = 'async',
  mediaPosition,
  contentClassName = '',
  onRevealChange,
  children,
  className = '',
  style,
  ...rest
}: ScrollExpandProps) => {
  const { rootRef, trackRef, stageRef, frameRef, mediaRef, titleRef, overlayRef, scrimRef, hintRef } = useScrollExpand(
    {
      startWidth,
      startHeight,
      startRadius,
      endRadius,
      mediaZoom,
      mediaEndZoom,
      scrollDistance,
      holdDistance,
      smoothing,
      overlayScrim,
      useWindowScroll,
      enabled,
    },
    mediaType,
    onRevealChange
  );

  const initial = getInitialStyles({
    enabled,
    startWidth,
    startHeight,
    startRadius,
    endRadius,
    mediaZoom,
    mediaEndZoom,
    mediaPosition,
    scrollDistance,
    holdDistance,
    useWindowScroll,
  });

  return (
    <div
      ref={rootRef}
      className={`relative w-full h-full ${useWindowScroll ? '' : SCROLLER_CLASS} ${className}`.trim()}
      style={style}
      {...rest}
    >
      <div ref={trackRef} className="relative w-full" style={initial.track}>
        <div
          ref={stageRef}
          className="sticky top-0 w-full overflow-hidden [--se-title-size:4rem]"
          style={initial.stage}
        >
          <div ref={frameRef} className="absolute inset-0" style={{ clipPath: initial.clipPath }}>
            <ScrollExpandMedia
              ref={mediaRef}
              mediaType={mediaType}
              src={src}
              poster={poster}
              alt={alt}
              loading={mediaLoading}
              decoding={mediaDecoding}
              style={initial.media}
            />
            <div
              ref={scrimRef}
              className="absolute inset-0 pointer-events-none bg-[linear-gradient(to_top,rgba(10,10,12,0.94)_0%,rgba(10,10,12,0.72)_18%,rgba(10,10,12,0.44)_50%,rgba(10,10,12,0.62)_100%)]"
              style={{ opacity: enabled ? 0 : overlayScrim }}
            />
            {children ? (
              <div
                ref={overlayRef}
                aria-hidden={enabled ? 'true' : 'false'}
                className={`absolute inset-0 flex flex-col items-center justify-center p-[6%] ${contentClassName}`.trim()}
                style={initial.overlay}
              >
                {children}
              </div>
            ) : null}
          </div>
          {title ? (
            <div
              ref={titleRef}
              className="absolute inset-0 flex items-center justify-center m-0 px-[6%] text-center font-bold leading-none tracking-[-0.03em] text-white [font-size:var(--se-title-size)] [text-shadow:0_2px_24px_rgba(0,0,0,0.45)] pointer-events-none"
              style={enabled ? undefined : HIDDEN_STYLE}
            >
              {title}
            </div>
          ) : null}
          {scrollHint ? (
            <div
              ref={hintRef}
              className="absolute inset-x-0 bottom-5 text-center text-[0.8125rem] tracking-[0.02em] text-[var(--se-hint-color,rgba(255,255,255,0.55))] pointer-events-none"
              style={enabled ? undefined : HIDDEN_STYLE}
            >
              {scrollHint}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default ScrollExpand;
